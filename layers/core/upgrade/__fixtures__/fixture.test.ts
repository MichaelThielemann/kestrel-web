import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { createApp, toNodeListener, use } from "h3";
import { createKestrelHandler } from "@michaelthielemann/kestrel-h3";
import { checkBoot, type BootInput, type Kestrel } from "@michaelthielemann/kestrel";
import { sandboxBootInput } from "@michaelthielemann/kestrel-upgrade/sandbox";
import { runUpgradeCli } from "@michaelthielemann/kestrel-upgrade/plugin";
import type { UpgradeReport } from "@michaelthielemann/kestrel-upgrade";
import { detectLayerProject, loadLayerProject } from "../load";
import { createLayerPlugin } from "../plugin";
import { cleanupAllFixtures, materializeFixture } from "./materialize";
import { realPresetError } from "./realPreset";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";

const execFileAsync = promisify(execFile);
const runningKestrels: Kestrel[] = [];

function runOptionsWithMajor6(options: Parameters<typeof runUpgradeCli>[1]): Parameters<typeof runUpgradeCli>[1] & { forceInstalledMajor: number } {
  return { ...options, forceInstalledMajor: 6 };
}

async function prepare(name: string): Promise<string> {
  const dir = materializeFixture(name);
  const nuxtBin = join(dir, "node_modules", ".bin", "nuxt");
  await execFileAsync(nuxtBin, ["prepare", dir], { cwd: dir, env: { ...process.env, NUXT_TELEMETRY_DISABLED: "1" } });
  return dir;
}

function readPackage(dir: string): { dependencies: Record<string, string> } {
  return boundaryCast<{ dependencies: Record<string, string> }>(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")), "json");
}

async function checkWithExit(dir: string): Promise<{ report: UpgradeReport; exitCode: number }> {
  const lines: string[] = [];
  const exitCode = await runUpgradeCli(["check", "--root", dir, "--from", "6.0.1", "--from-host", "3.0.1", "--json"], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) }));
  return { report: boundaryCast<UpgradeReport>(JSON.parse(lines.join("\n")), "json"), exitCode };
}

async function fixWriteYes(dir: string): Promise<number> {
  return runUpgradeCli(["fix", "--root", dir, "--from", "6.0.1", "--from-host", "3.0.1", "--write", "--yes"], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: () => undefined, stderr: () => undefined }));
}

async function loadProject(dir: string): Promise<import("@michaelthielemann/kestrel-upgrade/plugin").LoadedProject> {
  const { project, issues } = await loadLayerProject(dir);
  if (project === undefined) throw new Error(`project failed to load: ${issues.map((i) => i.message).join("; ")}`);
  return project;
}

/** Boots the fixed project for real and answers `POST /api/login` through the layer's own h3 handler. */
async function bootAndLogin(input: BootInput): Promise<number> {
  const { bootWithAdminBootstrapCheck } = await import("../../server/utils/admin-bootstrap");
  const kestrel = await bootWithAdminBootstrapCheck(input);
  runningKestrels.push(kestrel);
  await kestrel.start();
  const app = createApp();
  use(app, createKestrelHandler(kestrel, { mountPath: "/api" }));
  const server = createServer(toNodeListener(app));
  await new Promise<void>((res) => server.listen(0, "127.0.0.1", res));
  try {
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no server address");
    const res = await fetch(`http://127.0.0.1:${address.port}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "change-me" }),
    });
    return res.status;
  } finally {
    server.close();
  }
}

afterEach(async () => {
  cleanupAllFixtures();
  while (runningKestrels.length > 0) await runningKestrels.pop()?.stop();
});

const LAYER_RULES_SINCE_3_0_1 = ["deps/workspace-entries", "deps/nuxt-floor", "site/raw-html", "runtime/access-defaults", "preset/write-precondition"];

function layerRuleIds(report: UpgradeReport): string[] {
  const own = createLayerPlugin().rules ?? [];
  const ids = new Set(own.map((rule) => rule.id));
  return [...new Set(report.findings.map((f) => f.rule).filter((rule) => ids.has(rule)))].sort();
}

describe("site-3.0 (create-kestrel 3.0.1 template shape, presetModuleConfig, no overrides)", () => {
  it("check from kestrel 6.0.1 and layer 3.0.1 loads and boots the project and reports only what arrived in the layer after 3.0.1", async () => {
    const dir = await prepare("site-3.0");
    const { report, exitCode } = await checkWithExit(dir);
    expect(exitCode).toBe(1);
    expect(report.tiers).toMatchObject({ source: "done", load: "done", boot: "done" });
    expect(report.findings.filter((f) => f.severity === "error").map((f) => f.rule)).toEqual(["site/raw-html"]);
    expect(layerRuleIds(report)).toEqual([...LAYER_RULES_SINCE_3_0_1].sort());

    const entries = report.findings.find((f) => f.rule === "deps/workspace-entries");
    expect(entries?.fix.kind).toBe("auto");
    const rawHtml = report.findings.find((f) => f.rule === "site/raw-html");
    expect(rawHtml?.where.file).toContain("Prose.vue");
    expect(rawHtml?.fix.kind).toBe("manual");
    expect(report.findings.some((f) => f.rule === "offer/event-queue")).toBe(true);
  }, 120_000);

  it("without the starting versions it runs the same layer rules and no rule of the 2.x to 3.0 step", async () => {
    const dir = await prepare("site-3.0");
    const lines: string[] = [];
    await runUpgradeCli(["check", "--root", dir, "--json"], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) }));
    const report = boundaryCast<UpgradeReport>(JSON.parse(lines.join("\n")), "json");
    expect(layerRuleIds(report)).toEqual([...LAYER_RULES_SINCE_3_0_1].sort());
  }, 120_000);

  it("fix --write --yes carries the workspace entries into pnpm-workspace.yaml; the project still boots and a second check no longer reports them", async () => {
    const dir = await prepare("site-3.0");
    expect(await fixWriteYes(dir)).toBe(1);
    const workspace = readFileSync(join(dir, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toContain("@mapbox/node-pre-gyp>tar");

    const { report } = await checkWithExit(dir);
    expect(report.tiers).toMatchObject({ source: "done", load: "done", boot: "done" });
    expect(layerRuleIds(report)).toEqual(["deps/nuxt-floor", "preset/write-precondition", "runtime/access-defaults", "site/raw-html"]);
    expect(await realPresetError(dir)).toBeUndefined();
  }, 120_000);

  it("boots the untouched project and answers POST /api/login 200", async () => {
    const dir = await prepare("site-3.0");
    expect(await detectLayerProject(dir)).toBe(true);
    expect(await realPresetError(dir)).toBeUndefined();
    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);

    expect(await bootAndLogin({ ...project.input, root: dir })).toBe(200);
  }, 120_000);

  it("fix --write --answers switch-to-queue:yes switches delivery; the switched project still boots and logs in", async () => {
    const dir = await prepare("site-3.0");
    const eventPipelines = ["generateImageVariants", "publishPage", "unpublishPage", "reassignRevisionAuthor", "pageDependents", "settingsDependents", "mediaDependents"];
    const answersFile = join(dir, "answers.json");
    writeFileSync(answersFile, JSON.stringify({ "switch-to-queue": "yes", ...Object.fromEntries(eventPipelines.map((p) => [`idempotent:${p}`, "yes"])) }));
    await runUpgradeCli(["fix", "--root", dir, "--write", "--yes", "--answers", answersFile], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: () => undefined, stderr: () => undefined }));

    const model = readFileSync(join(dir, "shared", "model.ts"), "utf8");
    expect(model).toMatch(/"eventsQueue"/);
    expect(await realPresetError(dir)).toBeUndefined();

    const fixedProject = await loadProject(dir);
    const box = sandboxBootInput(fixedProject.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);
    expect(Object.values(fixedProject.input.modules).some((m) => m.name === "events/queue")).toBe(true);
    expect(Object.values(fixedProject.input.modules).some((m) => m.name === "events/direct")).toBe(false);

    const pkg = readPackage(dir);
    expect(pkg.dependencies).toHaveProperty("@michaelthielemann/kestrel-events-queue");
    expect(pkg.dependencies).not.toHaveProperty("@michaelthielemann/kestrel-events-direct");

    expect(await bootAndLogin({ ...fixedProject.input, root: dir })).toBe(200);
  }, 120_000);
});
