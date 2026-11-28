import { describe, expect, it } from "vitest";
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
