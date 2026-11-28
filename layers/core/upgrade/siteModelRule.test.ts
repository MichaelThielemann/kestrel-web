import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boot, defineConfig } from "@michaelthielemann/kestrel";
import { presetModules } from "#kestrel/modules";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import type { Edit, LoadedProject, RuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { siteModelOptionsRule } from "./siteModelRule";

const CONFIG = "/fake/kestrel.config.ts";
const MODEL = "/fake/shared/model.ts";

const config = `import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import { contentModel, contentTypes, features } from "./shared/model";

const modules = presetModuleConfig({
  model: contentModel,
  features,
});

export const preset = definePreset({ modules, features, collections: contentTypes });
`;

function contextFor(model: string, siteConfig: unknown, configSource = config): RuleContext {
  const project: LoadedProject = {
    input: { config: { modules: [{ use: "@michaelthielemann/kestrel-site-default", config: siteConfig }], triggers: [], http: null }, modules: [], pipelines: [] },
    kind: "kestrel-web",
    configFile: CONFIG,
    moduleFiles: new Map(),
    pipelineFiles: [],
    data: { presetProblems: [] },
  };
  return { root: "/fake", scratch: "/fake", project, bootCheck: { errors: [], warnings: [], notChecked: [] }, readFile: (file) => (file === CONFIG ? configSource : file === MODEL ? model : undefined), answers: new Map() };
}

function applied(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}

describe("siteModelOptionsRule", () => {
  it("is an error that passes both options when shared/model's prefixPrimary would fail the boot", async () => {
    const [finding] = await siteModelOptionsRule.check(contextFor('export const prefixPrimary = true;\nexport const homeSlug = "home";\n', { routes: { pages: { home: "home" } }, prefixPrimary: false }));
    expect(finding).toMatchObject({ rule: "preset/site-model-options", severity: "error" });
    if (finding?.fix.kind !== "auto") throw new Error("expected an automatic fix");
    const fixed = applied(config, finding.fix.edits);
    expect(fixed).toContain('import { contentModel, contentTypes, features, homeSlug, prefixPrimary } from "./shared/model";');
    expect(fixed).toContain("  features,\n  homeSlug,\n  prefixPrimary,\n});");
    expect(fixed).toContain("definePreset({ modules, features, collections: contentTypes })");
  });

  it("asks nothing of definePreset() once presetModuleConfig() takes both options", async () => {
    const passed = config.replace("  features,\n});", "  features,\n  homeSlug,\n  prefixPrimary,\n});");
    const findings = await siteModelOptionsRule.check(contextFor('export const prefixPrimary = true;\nexport const homeSlug = "start";\n', { routes: { pages: { home: "start" } }, prefixPrimary: true }, passed));
    expect(findings).toEqual([]);
  });

  const handWritten = `import { definePreset } from "#kestrel/pipelines";
import { contentTypes, features } from "./shared/model";

const modules = [
  { use: "@michaelthielemann/kestrel-site-default", config: { prefixPrimary: false, routes: { pages: { home: "home" } } } },
];

export const preset = definePreset({ modules, features, collections: contentTypes });
`;

  it("finds nothing in a hand-written module list whose site-default matches shared/model", async () => {
    const findings = await siteModelOptionsRule.check(contextFor('export const prefixPrimary = false;\nexport const homeSlug = "home";\n', { prefixPrimary: false, routes: { pages: { home: "home" } } }, handWritten));
    expect(findings).toEqual([]);
  });

  it("is an error naming the hand-written site-default entry when that entry disagrees with shared/model", async () => {
    const [finding] = await siteModelOptionsRule.check(contextFor('export const prefixPrimary = true;\nexport const homeSlug = "home";\n', { prefixPrimary: false, routes: { pages: { home: "home" } } }, handWritten));
    expect(finding).toMatchObject({ rule: "preset/site-model-options", severity: "error", fix: { kind: "manual" } });
    expect(finding?.suggestion).toBe('give the hand-written site-default entry prefixPrimary true and routes.pages.home "home" from shared/model, and a delivery-static entry the same prefixPrimary');
  });

  it("leaves a hand-written site-default without routes to the boot, which refuses the preset's path steps", async () => {
    const withoutRoutes = handWritten.replace("config: { prefixPrimary: false, routes: { pages: { home: \"home\" } } }", "config: {}");
    expect(withoutRoutes).toContain("kestrel-site-default\", config: {} }");
    expect(await siteModelOptionsRule.check(contextFor('export const prefixPrimary = false;\nexport const homeSlug = "home";\n', {}, withoutRoutes))).toEqual([]);

    const dataDir = mkdtempSync(join(tmpdir(), "kestrel-web-site-without-routes-"));
    try {
      const derived = presetModuleConfig({
        dataDir,
        blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: join(dataDir, "blobs") } },
        model: { locales: ["en"], defaultLocale: "en", types: { pages: { kind: "multi", fields: { slug: { type: "slug", required: true }, title: { type: "text", required: true }, status: { type: "enum", options: ["draft", "finished", "published"], required: true } } } } },
        features: [],
        roles: { roles: { admin: ["*"] }, anonymous: [] },
        bootstrap: { username: "admin", passwordHash: "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98" },
      });
      const modules = derived.map((entry) => (entry.use === "@michaelthielemann/kestrel-site-default" ? { use: entry.use, config: {} } : entry));
      const preset = definePreset({ modules, features: [], unlimitedLogin: true, collections: { pages: { kind: "multi", fields: { slug: { type: "slug", required: true }, title: { type: "text", required: true }, status: { type: "enum", options: ["draft", "finished", "published"], required: true } } } } });
      const config = defineConfig({ modules, triggers: preset.triggers, http: null });
      await expect(boot({ config, modules: presetModules(config.modules), pipelines: preset.pipelines })).rejects.toThrow(/site\.indexPath needs "routes"/);
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  }, 60_000);

  it("keeps warning for presetModuleConfig() called with a variable, whose options it cannot read", async () => {
    const variable = config.replace("presetModuleConfig({\n  model: contentModel,\n  features,\n})", "presetModuleConfig(moduleOptions)");
    const [finding] = await siteModelOptionsRule.check(contextFor('export const prefixPrimary = false;\nexport const homeSlug = "home";\n', { routes: { pages: { home: "home" } } }, variable));
    expect(variable).toContain("presetModuleConfig(moduleOptions)");
    expect(finding).toMatchObject({ severity: "warning", suggestion: "pass homeSlug and prefixPrimary from shared/model to presetModuleConfig()" });
  });

  it("is a warning while shared/model keeps the defaults", async () => {
    const [finding] = await siteModelOptionsRule.check(contextFor('export const prefixPrimary = false;\nexport const homeSlug = "home";\n', { routes: { pages: { home: "home" } } }));
    expect(finding?.severity).toBe("warning");
  });
});
