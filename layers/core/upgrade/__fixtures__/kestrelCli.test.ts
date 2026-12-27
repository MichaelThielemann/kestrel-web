import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkBoot, silentLogger, type BootCheck } from "@michaelthielemann/kestrel";
import { loadHostPlugins, PLUGIN_API_VERSION, scanHosts, selectHostPlugin } from "@michaelthielemann/kestrel-upgrade/hosts";
import { runUpgradeCli, type HostProblem, type LoadIssue, type UpgradePlugin } from "@michaelthielemann/kestrel-upgrade/plugin";
import { sandboxBootInput } from "@michaelthielemann/kestrel-upgrade/sandbox";
import { createScratchCopy, removeScratchCopy } from "@michaelthielemann/kestrel-upgrade/scratch";
import type { UpgradeReport } from "@michaelthielemann/kestrel-upgrade";
import { cleanupAllFixtures, materializeFixture, materializeProject } from "./materialize";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const PLAYGROUND = join(REPO_ROOT, "playground");
const CLI_VERSION: string = boundaryCast<{ version: string }>(JSON.parse(readFileSync(join(REPO_ROOT, "node_modules/@michaelthielemann/kestrel/package.json"), "utf8")), "json").version;
const HOST = { pluginApiVersion: PLUGIN_API_VERSION, cliVersion: CLI_VERSION };

afterEach(() => {
  vi.unstubAllEnvs();
  cleanupAllFixtures();
});

function playgroundProject(edit?: (config: string) => string): string {
  return materializeProject("kestrel-web-playground-project", (dir) => {
    for (const entry of ["kestrel.config.ts", "shared", "app"]) cpSync(join(PLAYGROUND, entry), join(dir, entry), { recursive: true });
    writeFileSync(join(dir, "nuxt.config.ts"), 'export default defineNuxtConfig({ compatibilityDate: "2026-08-28", extends: ["@michaelthielemann/kestrel-web"] });\n');
    writeFileSync(join(dir, "package.json"), `${JSON.stringify({ name: "example-site", private: true, type: "module", dependencies: { "@michaelthielemann/kestrel-web": "*" } }, null, 2)}\n`);
    if (edit !== undefined) writeFileSync(join(dir, "kestrel.config.ts"), edit(readFileSync(join(dir, "kestrel.config.ts"), "utf8")));
  });
}

async function discoveredPlugin(root: string): Promise<UpgradePlugin> {
  const scan = scanHosts(root, { cliVersion: CLI_VERSION });
  expect(scan.refused).toEqual([]);
  expect(scan.outdated).toEqual([]);
  const { loaded, refused } = await loadHostPlugins(scan.loadable, HOST);
  expect(refused).toEqual([]);
  const selection = await selectHostPlugin(loaded, root);
  if (!selection.ok || selection.active === undefined) throw new Error("no host plugin detects the project");
  return selection.active.plugin;
}

interface Checked {
  issues: LoadIssue[];
  bootCheck?: BootCheck;
  host: HostProblem[];
}

async function checkLikeTheCli(root: string): Promise<Checked> {
  const plugin = await discoveredPlugin(root);
  const scratch = await createScratchCopy(root);
  try {
    const { project, issues } = await plugin.load(root, scratch.dir, new Map());
    if (project === undefined) return { issues, host: [] };
    const box = sandboxBootInput(project.input, { dir: scratch.dir, ...(plugin.sandbox === undefined ? {} : { entries: plugin.sandbox }) });
    const bootCheck = await checkBoot({ ...box.input, root: scratch.dir, logger: silentLogger }, { setup: box.setup });
    const host = plugin.hostChecks === undefined ? [] : [...(await plugin.hostChecks(project, bootCheck))];
    return { issues, bootCheck, host };
  } finally {
    await removeScratchCopy(scratch);
  }
}

describe("the kestrel CLI's view of the playground's project, through the plugin the layer registers", () => {
  it("checks clean: it loads, boots without an error and passes every check the layer's server adds", async () => {
    const result = await checkLikeTheCli(playgroundProject());
    expect(result.issues).toEqual([]);
    expect(result.bootCheck?.errors).toEqual([]);
    expect(result.bootCheck?.notChecked).toEqual([]);
    expect(result.host).toEqual([]);
    expect(result.bootCheck?.manifest?.pipelines.some((pipeline) => pipeline.name === "updatePage")).toBe(true);
  }, 180_000);

  it("names a declared type in a collection's rows whose schema refers to a part of itself", async () => {
    const root = playgroundProject();
    const edited = (file: string, from: string, to: string): void => {
      const path = join(root, "shared", file);
      const before = readFileSync(path, "utf8");
      const after = before.replace(from, to);
      expect(after).not.toBe(before);
      writeFileSync(path, after);
    };
    edited("model.ts", 'phone: { type: "text" },', 'phone: { type: "text" }, panels: { type: "json" },');
    edited("collections-ui.ts", 'fields: ["profile", "phone"], tracks: [1, 1]', 'fields: ["profile", "phone", "panels"], tracks: [1, 1, 1]');
    edited("collections-ui.ts", 'phone: { en: "Internal phone", de: "Interne Telefonnummer" }, status: "Status" },\n    fieldOverrides: {', 'phone: { en: "Internal phone", de: "Interne Telefonnummer" }, status: "Status" },\n    fieldOverrides: { panels: { type: "repeater", options: { fields: { card: { type: "card" } } } },');
    edited("field-types.ts", "defineFieldTypes({", 'defineFieldTypes({ card: { storage: "json", schema: { type: "object", properties: { cover: { $ref: "#/$defs/file" } }, $defs: { file: { type: "string", "x-kestrel-ref": "media" } } }, empty: {} },');
    const { issues } = await checkLikeTheCli(root);
    expect(issues.map((issue) => issue.file)).toEqual(["kestrel.config.ts"]);
    expect(issues[0]?.message).toMatch(/^team\.panels, field "card": .*"\$ref": "#\/\$defs\/file"/);
  }, 180_000);

  it("describes updatePage's atomic group and relay, and the event pipelines behind it, with the events queue on", async () => {
    const previous = process.env.KESTREL_PLAYGROUND_EVENTS_QUEUE;
    process.env.KESTREL_PLAYGROUND_EVENTS_QUEUE = "1";
    try {
      const result = await checkLikeTheCli(playgroundProject());
      expect(result.bootCheck?.errors).toEqual([]);
      const manifest = result.bootCheck?.manifest;
      const updatePage = manifest?.pipelines.find((pipeline) => pipeline.name === "updatePage");
      expect(updatePage?.steps.some((step) => step.atomic !== undefined)).toBe(true);
      expect(updatePage?.steps.some((step) => step.name === "events.relay")).toBe(true);
      expect(manifest?.triggers.events.some((trigger) => trigger.pipeline === "publishPage")).toBe(true);
      expect(manifest?.modules.some((mod) => mod.use === "@michaelthielemann/kestrel-events-queue")).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.KESTREL_PLAYGROUND_EVENTS_QUEUE;
      else process.env.KESTREL_PLAYGROUND_EVENTS_QUEUE = previous;
    }
  }, 180_000);

  it("derives the pipelines that run the entries of a job as the server does, from a project's own pipelines, and names the action none can run", async () => {
    vi.stubEnv("KESTREL_PLAYGROUND_EVENTS_QUEUE", "1");
    const root = playgroundProject();
    mkdirSync(join(root, "pipelines"));
    writeFileSync(
      join(root, "pipelines", "index.ts"),
      [
        'import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";',
        'import { preset } from "~~/kestrel.config";',
        'const own: Record<string, string> = { deletePage: "authn.requireRecentAuth:900", deleteBlog: "authz.require:blog.publish" };',
        "export const pipelines = preset.pipelines.map((pipeline) => {",
        "  const step = own[pipeline.name];",
        "  return step === undefined ? pipeline : definePipeline({ name: pipeline.name, steps: [...pipeline.steps.slice(0, 2), step, ...pipeline.steps.slice(2)] });",
        "});",
        "",
      ].join("\n"),
    );
    const result = await checkLikeTheCli(root);
    expect(result.issues).toEqual([]);
    expect(result.bootCheck?.errors).toEqual([]);
    const pipelines = new Map(result.bootCheck?.manifest?.pipelines.map((pipeline) => [pipeline.name, pipeline.steps.map((step) => step.spec)]));
    expect(pipelines.get("bulkDeleteBlog")).toContain("authz.require:blog.publish");
    expect(pipelines.has("bulkDeletePage")).toBe(false);
    expect(pipelines.has("startBulkPageDelete")).toBe(false);
    const said = [...(result.bootCheck?.warnings ?? []), ...result.host].filter((warning) => /bulk/i.test(JSON.stringify(warning)));
    expect(said).toEqual([expect.objectContaining({ code: "host-warning", check: "preset/bulk-not-derivable", pipeline: "bulkDeletePage" })]);
    expect(JSON.stringify(said)).toContain("authn.requireRecentAuth");
  }, 180_000);

  it("reports a preset problem the layer's server would refuse to boot with as a host error", async () => {
    const root = playgroundProject((config) => config.replace("collectionsUi, fieldTypes", 'collectionsUi, homeSlug: "start", fieldTypes'));
    const result = await checkLikeTheCli(root);
    expect(result.host).toContainEqual(expect.objectContaining({ code: "preset/home-slug", severity: "error", owner: "kestrel-web" }));
  }, 180_000);

  it("reports a collection fieldLayout that leaves out a declared field as a host error, naming collection and field", async () => {
    const root = playgroundProject();
    const uiFile = join(root, "shared", "collections-ui.ts");
    const accentRow = "        { kind: 'row', fields: ['accent'], tracks: [1] },\n";
    const source = readFileSync(uiFile, "utf8");
    expect(source).toContain(accentRow);
    writeFileSync(uiFile, source.replace(accentRow, ""));
    const result = await checkLikeTheCli(root);
    const layout = result.host.filter((problem) => problem.code === "collection-layout");
    expect(layout).toEqual([expect.objectContaining({ severity: "error", owner: "kestrel-web" })]);
    expect(layout[0]?.reason).toContain('"pages" fieldLayout does not name "accent"');
  }, 180_000);

  it("reports a block fieldLayout that leaves out a field as a host error, naming the block file and the field", async () => {
    const root = playgroundProject();
    writeFileSync(
      join(root, "app", "blocks", "Notice.vue"),
      "<script setup lang=\"ts\">\ndefineProps({ title: textField(), note: textField() })\ndefineBlock({ label: 'Notice', fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }] })\n</script>\n<template><p /></template>\n",
    );
    const result = await checkLikeTheCli(root);
    const layout = result.host.filter((problem) => problem.code === "block-layout");
    expect(layout).toEqual([expect.objectContaining({ severity: "error", owner: "kestrel-web" })]);
    expect(layout[0]?.reason).toContain('Notice.vue: fieldLayout does not name "note"');
  }, 180_000);

  it("names every warning of the host once, whether the preset checks or the boot check carry it, with the fix apart", async () => {
    vi.stubEnv("NUXT_PUBLIC_SITE_URL", "");
    const targetsOnly = [
      "const listed = modules.map((entry) => (entry.use === \"@michaelthielemann/kestrel-references-default\"",
      "  ? { use: entry.use, config: { targets: { pages: { content: \"pages\" }, blog: { content: \"blog\" }, team: { content: \"team\" }, departments: { content: \"departments\" }, media: { media: true } } } }",
      "  : entry));",
      "export const preset = definePreset({ modules: listed,",
    ].join("\n");
    const root = playgroundProject((config) => config.replace("export const preset = definePreset({ modules,", targetsOnly).replace("defineConfig({ modules,", "defineConfig({ modules: listed,"));
    await checkLikeTheCli(root);
    const result = await checkLikeTheCli(root);
    const booted = result.bootCheck?.warnings ?? [];
    const said = [...booted.map((warning) => warning.message), ...result.host.filter((problem) => problem.severity === "warning").map((problem) => problem.reason)];
    expect(said.filter((message) => message.includes("in references-default config"))).toHaveLength(1);
    expect(said.filter((message) => message.includes("NUXT_PUBLIC_SITE_URL is not set"))).toHaveLength(1);
    expect(new Set(said).size).toBe(said.length);
    expect(booted).toContainEqual(expect.objectContaining({ code: "host-warning", check: "preset/site-url-unset", hint: "set NUXT_PUBLIC_SITE_URL to the public address of the site" }));
    expect(result.host.find((problem) => problem.code === "preset/references-needs-schemas")?.hint).toMatch(/^set schemas: referenceSchemas\(/);
  }, 180_000);

  it("warns once about a module list that does not come from presetModuleConfig()", async () => {
    const byHand = [
      "const listed = modules.map((entry) => ({ use: entry.use, config: effectiveModuleConfig(entry) }));",
      "export const preset = definePreset({ modules: listed,",
    ].join("\n");
    const root = playgroundProject((config) => `import { effectiveModuleConfig } from "@michaelthielemann/kestrel";\n${config.replace("export const preset = definePreset({ modules,", byHand).replace("defineConfig({ modules,", "defineConfig({ modules: listed,")}`);
    const result = await checkLikeTheCli(root);
    expect(result.bootCheck?.errors).toEqual([]);
    expect(result.host.filter((problem) => problem.code === "preset/hand-written-modules")).toEqual([expect.objectContaining({ severity: "warning", owner: "kestrel-web" })]);
    expect((result.bootCheck?.warnings ?? []).filter((warning) => warning.message.includes("module list does not come from"))).toEqual([]);
  }, 180_000);

  it("boots a references-default entry with targets alone and reports the missing schemas as a host warning naming the fix", async () => {
    const targetsOnly = [
      "const listed = modules.map((entry) => (entry.use === \"@michaelthielemann/kestrel-references-default\"",
      "  ? { use: entry.use, config: { targets: { pages: { content: \"pages\" }, blog: { content: \"blog\" }, team: { content: \"team\" }, departments: { content: \"departments\" }, media: { media: true } } } }",
      "  : entry));",
      "export const preset = definePreset({ modules: listed,",
    ].join("\n");
    const root = playgroundProject((config) => config.replace("export const preset = definePreset({ modules,", targetsOnly).replace("defineConfig({ modules,", "defineConfig({ modules: listed,"));
    const result = await checkLikeTheCli(root);
    expect(result.issues).toEqual([]);
    expect(result.bootCheck?.errors).toEqual([]);
    const warning = result.host.find((problem) => problem.code === "preset/references-needs-schemas");
    expect(warning).toMatchObject({ severity: "warning", owner: "kestrel-web" });
    expect(warning?.reason).toMatch(/needs schemas? .*"pages\.body".* in references-default config/);
    expect(warning?.hint).toMatch(/^set schemas: referenceSchemas\(/);
    expect(result.host.filter((problem) => problem.severity === "error")).toEqual([]);
  }, 180_000);
});

describe("kestrel upgrade through the plugin the layer registers", () => {
  it("finds the layer's rules on a 3.x project without a layer binary", async () => {
    const root = materializeFixture("site-3.0");
    const plugin = await discoveredPlugin(root);
    const lines: string[] = [];
    await runUpgradeCli(["check", "--root", root, "--json"], { plugins: [plugin], stdout: (line) => lines.push(line), stderr: () => undefined });
    const report = boundaryCast<UpgradeReport>(JSON.parse(lines.join("\n")), "json");
    expect(plugin.kind).toBe("kestrel-web");
    expect(report.findings.some((finding) => finding.rule === "site/raw-html")).toBe(true);
    expect(report.findings.some((finding) => finding.rule === "deps/host-outdated")).toBe(false);
  }, 180_000);

  it("leaves out the rules a project coming from layer 4.0.0 has already passed, and keeps them for one coming from 3.0.1", async () => {
    const root = materializeFixture("site-3.0");
    const plugin = await discoveredPlugin(root);
    const layerFindings = async (fromHost: string): Promise<string[]> => {
      const lines: string[] = [];
      await runUpgradeCli(["check", "--root", root, "--from-host", fromHost, "--json"], { plugins: [plugin], stdout: (line) => lines.push(line), stderr: () => undefined });
      const ids = new Set((plugin.rules ?? []).map((rule) => rule.id));
      return boundaryCast<UpgradeReport>(JSON.parse(lines.join("\n")), "json").findings.map((finding) => finding.rule).filter((rule) => ids.has(rule));
    };
    expect(await layerFindings("3.0.1")).toContain("site/raw-html");
    expect(await layerFindings("4.0.0")).toEqual([]);
  }, 180_000);
});
