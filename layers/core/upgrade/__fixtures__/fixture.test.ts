import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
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
import { configCompileErrors, realPresetError } from "./realPreset";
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

async function check(dir: string): Promise<UpgradeReport> {
  const { report } = await checkWithExit(dir);
  return report;
}

function readPackage(dir: string): { dependencies: Record<string, string> } {
  return boundaryCast<{ dependencies: Record<string, string> }>(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")), "json");
}

async function checkWithExit(dir: string): Promise<{ report: UpgradeReport; exitCode: number }> {
  const lines: string[] = [];
  const exitCode = await runUpgradeCli(["check", "--root", dir, "--json"], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) }));
  return { report: boundaryCast<UpgradeReport>(JSON.parse(lines.join("\n")), "json"), exitCode };
}

async function fixWriteYes(dir: string): Promise<number> {
  return runUpgradeCli(["fix", "--root", dir, "--write", "--yes"], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: () => undefined, stderr: () => undefined }));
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

describe("site-2.0 (create-kestrel template shape, presetModuleConfig, no overrides)", () => {
  it("check on the untouched fixture finds the range bumps and the missing sanitizeSvg feature; the project itself does not load yet (the real preset error, not a false green)", async () => {
    const dir = await prepare("site-2.0");
    const report = await check(dir);
    expect(report.tiers.source).toBe("failed");
    expect(report.tiers.load).toBe("not-run");
    expect(report.tiers.boot).toBe("not-run");

    const errorRules = new Set(report.findings.filter((f) => f.severity === "error").map((f) => f.rule));
    expect(errorRules).toEqual(new Set(["deps/kestrel-range", "deps/layer-range", "preset/missing-sanitize-svg", "load/failed"]));

    const layerRange = report.findings.find((f) => f.rule === "deps/layer-range");
    expect(layerRange?.fix.kind).toBe("auto");

    const sanitizeSvg = report.findings.find((f) => f.rule === "preset/missing-sanitize-svg");
    expect(sanitizeSvg?.fix.kind).toBe("auto");

    const loadFailed = report.findings.find((f) => f.rule === "load/failed");
    expect(loadFailed?.where.file).toBe("shared/model.ts");
    expect(loadFailed?.message).toContain('the "sanitizeSvg" feature is not enabled');

    expect(report.findings.some((f) => f.rule === "offer/event-queue")).toBe(false);
  }, 60_000);

  it("a second check, after fixing the range bumps and sanitizeSvg, loads the project, boots it and offers the queue switch", async () => {
    const dir = await prepare("site-2.0");
    await fixWriteYes(dir);
    const report = await check(dir);
    expect(report.tiers.boot).toBe("done");
    expect(report.findings.some((f) => f.severity === "error")).toBe(false);

    const offer = report.findings.find((f) => f.rule === "offer/event-queue");
    expect(offer?.message).toBe("can switch to the queue");
    expect(offer?.fix).toMatchObject({ kind: "ask", question: "switch-to-queue", defaultValue: "no" });

    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);
  }, 60_000);

  it("fix --write --yes bumps the ranges and adds sanitizeSvg; the fixed project boots and answers POST /api/login 200", async () => {
    const dir = await prepare("site-2.0");
    await fixWriteYes(dir);

    const pkg = readPackage(dir);
    expect(pkg.dependencies["@michaelthielemann/kestrel-web"]).toBe("^3.0.0");

    const model = readFileSync(join(dir, "shared", "model.ts"), "utf8");
    expect(model).toMatch(/"sanitizeSvg"/);
    expect(await realPresetError(dir)).toBeUndefined();

    expect(await detectLayerProject(dir)).toBe(true);
    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);

    const status = await bootAndLogin({ ...project.input, root: dir });
    expect(status).toBe(200);
  }, 60_000);

  it("a check run right after fix --write --yes loads and boots cleanly, with no preset/missing-sanitize-svg finding left", async () => {
    const dir = await prepare("site-2.0");
    await fixWriteYes(dir);

    const report = await check(dir);
    expect(report.tiers.source).toBe("done");
    expect(report.tiers.load).toBe("done");
    expect(report.tiers.boot).toBe("done");
    expect(report.findings.some((f) => f.rule === "preset/missing-sanitize-svg")).toBe(false);
    expect(report.findings.filter((f) => f.severity === "error")).toEqual([]);
  }, 60_000);

  it("fix --write --answers switch-to-queue:yes switches delivery; the switched project still boots and logs in", async () => {
    const dir = await prepare("site-2.0");
    await fixWriteYes(dir); // unblocks the project's own load first (bumps ranges, adds sanitizeSvg)
    const eventPipelines = ["generateImageVariants", "publishPage", "unpublishPage", "reassignRevisionAuthor", "pageDependents", "settingsDependents", "mediaDependents"];
    const answersFile = join(dir, "answers.json");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(answersFile, JSON.stringify({ "switch-to-queue": "yes", ...Object.fromEntries(eventPipelines.map((p) => [`idempotent:${p}`, "yes"])) }));
    await runUpgradeCli(["fix", "--root", dir, "--write", "--yes", "--answers", answersFile], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: () => undefined, stderr: () => undefined }));

    const model = readFileSync(join(dir, "shared", "model.ts"), "utf8");
    expect(model).toMatch(/"eventsQueue"/);
    expect(await realPresetError(dir)).toBeUndefined();

    const fixedProject = await loadProject(dir);
    const box = sandboxBootInput(fixedProject.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);
    expect(fixedProject.input.modules.some((m) => m.name === "events/queue")).toBe(true);
    expect(fixedProject.input.modules.some((m) => m.name === "events/direct")).toBe(false);

    // The engine's own package.json swap (offer/event-queue's withPackageJsonFallback), not a second edit
    // of the layer's switchEdits: this plugin's own edits never touch package.json.
    const pkg = readPackage(dir);
    expect(pkg.dependencies).toHaveProperty("@michaelthielemann/kestrel-events-queue");
    expect(pkg.dependencies).not.toHaveProperty("@michaelthielemann/kestrel-events-direct");

    const status = await bootAndLogin({ ...fixedProject.input, root: dir });
    expect(status).toBe(200);
  }, 60_000);
});

describe("site-2.0-custom (hand-written module list, eventsQueue already on, a 2.x-shaped override)", () => {
  it("check on the untouched fixture finds the range bumps and the missing sanitizeSvg feature; the project itself does not load yet, so the relayPipelines and override findings (which need it) don't appear", async () => {
    const dir = await prepare("site-2.0-custom");
    const report = await check(dir);
    expect(report.tiers.source).toBe("failed");
    expect(report.tiers.load).toBe("not-run");

    const layerRange = report.findings.find((f) => f.rule === "deps/layer-range");
    expect(layerRange?.fix.kind).toBe("auto");
    const sanitizeSvg = report.findings.find((f) => f.rule === "preset/missing-sanitize-svg");
    expect(sanitizeSvg?.fix.kind).toBe("auto");

    for (const rule of ["preset/relay-scope", "preset/override-group", "preset/override-relay", "offer/event-queue"]) {
      expect(report.findings.find((f) => f.rule === rule)).toBeUndefined();
    }
  }, 60_000);

  it("one fix --write --yes, running to a fixpoint, applies relayPipelines, the lanes, the delivery dependencies and the forward-port for deletePage, and a check afterwards reports none of them", async () => {
    const dir = await prepare("site-2.0-custom");
    await fixWriteYes(dir);
    const report = await check(dir);
    expect(report.tiers.load).toBe("done");
    for (const rule of ["preset/relay-scope", "preset/queue-lanes", "preset/delivery-dependencies", "preset/override-group", "preset/override-relay", "preset/override-path-steps", "offer/event-queue"]) {
      expect(report.findings.find((f) => f.rule === rule), rule).toBeUndefined();
    }
    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config).toMatch(/relayPipelines:\s*\["publishPage",\s*"unpublishPage"\]/);
    expect(config).toMatch(/"site\.indexPath:pages"\s*\]\s*\},\s*"site\.announcePaths",\s*"events\.relay"/);
  }, 120_000);

  it("fix --write --yes forward-ports deletePage's override, adds relayPipelines and bumps ranges; the fixed project boots and answers POST /api/login 200", async () => {
    const dir = await prepare("site-2.0-custom");
    await fixWriteYes(dir);

    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config).toMatch(/relayPipelines:\s*\["publishPage",\s*"unpublishPage"\]/);
    expect(config).toMatch(/lanes:\s*\{\s*pages:\s*\["republishOutput",\s*"refreshLlms"\],\s*indexes:\s*\["refreshIndexes"\],\s*variants:\s*\["generateImageVariants"\]\s*\},\s*delayMs:\s*\{\s*refreshIndexes:\s*1000,\s*refreshLlms:\s*3000\s*\}/);
    expect(config).toContain('overrides: { "@michaelthielemann/kestrel-delivery-static": { dependencies: { render: "events", rendererReadsDocument: true, maxAgeSeconds: 86400, maxAttempts: 5, backoffSeconds: [5, 30, 120, 600] } } }');
    expect(await realPresetError(dir)).toBeUndefined();
    expect(configCompileErrors(join(dir, "kestrel.config.ts"))).toEqual([]);
    expect(config).toMatch(/\{\s*atomic:\s*\[\s*"references\.guard:pages",\s*"content\.remove:pages",\s*"references\.unindex:pages",\s*"links\.unextract:pages",\s*"events\.emit:page\.deleted",\s*"site\.indexPath:pages"\s*\]\s*\}/);
    expect(config).toMatch(/"site\.indexPath:pages"\s*\]\s*\},\s*"site\.announcePaths",\s*"events\.relay"/);

    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);

    const status = await bootAndLogin({ ...project.input, root: dir });
    expect(status).toBe(200);
  }, 60_000);

  it("a second fix makes no further edit at all", async () => {
    const dir = await prepare("site-2.0-custom");
    await fixWriteYes(dir);
    const beforeConfig = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    const beforePkg = readFileSync(join(dir, "package.json"), "utf8");
    await fixWriteYes(dir);
    expect(readFileSync(join(dir, "kestrel.config.ts"), "utf8")).toBe(beforeConfig);
    expect(readFileSync(join(dir, "package.json"), "utf8")).toBe(beforePkg);
  }, 60_000);
});

describe("site-2.0-withdelivery (features built by a function call, not a plain array literal)", () => {
  it("never reports success while the real load fails: preset/missing-sanitize-svg stays silent, a manual load/failed finding names shared/model.ts, and the exit code is not 0", async () => {
    const dir = await prepare("site-2.0-withdelivery");
    const { report, exitCode } = await checkWithExit(dir);

    expect(report.tiers.source).toBe("failed");
    expect(report.tiers.load).toBe("not-run");
    expect(report.findings.some((f) => f.rule === "preset/missing-sanitize-svg")).toBe(false);

    const loadFailed = report.findings.find((f) => f.rule === "load/failed");
    expect(loadFailed?.severity).toBe("error");
    expect(loadFailed?.fix.kind).toBe("manual");
    expect(loadFailed?.where.file).toBe("shared/model.ts");
    expect(loadFailed?.message).toContain('"sanitizeSvg"');
    expect(loadFailed?.message).toContain('the "sanitizeSvg" feature is not enabled');

    expect(exitCode).not.toBe(0);
  }, 60_000);

  it("fix --write --yes also cannot succeed: it makes no edit and its own exit code is not 0", async () => {
    const dir = await prepare("site-2.0-withdelivery");
    const before = readFileSync(join(dir, "shared", "model.ts"), "utf8");
    const exitCode = await fixWriteYes(dir);
    expect(readFileSync(join(dir, "shared", "model.ts"), "utf8")).toBe(before);
    expect(exitCode).not.toBe(0);
  }, 60_000);
});

describe("site-2.0-bad-override (presetModuleConfig's own overrides names a module that is not enabled)", () => {
  it("surfaces the real preset error verbatim as load/failed, not swallowed or replaced by an unrelated finding", async () => {
    const dir = await prepare("site-2.0-bad-override");
    const { report, exitCode } = await checkWithExit(dir);

    expect(report.tiers.source).toBe("failed");
    const loadFailed = report.findings.find((f) => f.rule === "load/failed");
    expect(loadFailed?.message).toBe('presetModuleConfig: overrides name module "@michaelthielemann/kestrel-nonexistent-module" which is not enabled');
    expect(loadFailed?.where.file).toBe("kestrel.config.ts");
    expect(report.findings.some((f) => f.rule === "preset/missing-sanitize-svg")).toBe(false);
    expect(exitCode).not.toBe(0);
  }, 60_000);
});

describe("site-2.0-static-rules (the settings-key, route-cache and publish-all reminders wired end to end through the real CLI)", () => {
  it("check finds the old site:settings key, the page-route cache rule and the Publish all reminder, on the very first run", async () => {
    const dir = await prepare("site-2.0-static-rules");
    const report = await check(dir);

    const settingsKey = report.findings.find((f) => f.rule === "site/settings-key");
    expect(settingsKey?.message).toContain("refreshNuxtData");
    expect(settingsKey?.severity).toBe("error");

    const routeCache = report.findings.find((f) => f.rule === "static/route-cache");
    expect(routeCache?.message).toContain('routeRules["/about/**"]');
    expect(routeCache?.severity).toBe("info");

    const publishAll = report.findings.find((f) => f.rule === "ops/publish-all");
    expect(publishAll?.suggestion).toContain("re-renders every published page in the background");
    expect(publishAll?.severity).toBe("info");
  }, 60_000);
});

describe("site-2.0-inline-features (features declared directly in kestrel.config.ts, not imported from shared/model.ts)", () => {
  it("names kestrel.config.ts, not shared/model.ts, as the file to fix", async () => {
    const dir = await prepare("site-2.0-inline-features");
    const report = await check(dir);

    const loadFailed = report.findings.find((f) => f.rule === "load/failed");
    expect(loadFailed?.where.file).toBe("kestrel.config.ts");
    expect(loadFailed?.message).toContain("kestrel.config.ts's features is missing");
  }, 60_000);
});

describe("site-2.0-dependents (a literal delivery-static entry, a 2.x setSettings override, an own media trigger, a cached server read)", () => {
  it("check finds the missing delivery dependencies, the setSettings override and the notes about media events, old answers and caches", async () => {
    const dir = await prepare("site-2.0-dependents");
    const report = await check(dir);
    expect(report.tiers.load).toBe("done");

    const dependencies = report.findings.find((f) => f.rule === "preset/delivery-dependencies");
    expect(dependencies?.fix.kind).toBe("auto");
    expect(dependencies?.severity).toBe("warning");

    expect(report.findings.find((f) => f.rule === "preset/override-group" && f.where.pipeline === "setSettings")?.fix.kind).toBe("auto");
    const emit = report.findings.find((f) => f.rule === "preset/override-emit");
    expect(emit?.fix.kind).toBe("auto");
    expect(emit?.message).toContain('drops "events.emit:settings.updated"');
    expect(report.findings.find((f) => f.rule === "preset/override-relay")).toBeUndefined();
    expect(report.findings.find((f) => f.rule === "preset/settings-llms")).toBeUndefined();

    const mediaEvents = report.findings.find((f) => f.rule === "runtime/media-event-ids");
    expect(mediaEvents?.where.pipeline).toBe("syncPublicMedia");
    expect(report.findings.find((f) => f.rule === "responses/delivery-async")?.message).toContain("_llms");
    expect(report.findings.find((f) => f.rule === "static/server-cache")?.message).toContain("defineCachedFunction");
  }, 60_000);

  it("fix --write --yes leaves a project the real definePreset() accepts on the inline delivery: background render dependencies, the settings write grouped, emitted and relayed", async () => {
    const dir = await prepare("site-2.0-dependents");
    await fixWriteYes(dir);
    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config).toContain('dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds: 86400 }');
    expect(config).toContain('{ atomic: ["content.set:settings"] }, "events.emit:settings.updated", "events.relay"');
    expect(config).not.toContain('"delivery.exportLlms"');
    expect(await realPresetError(dir)).toBeUndefined();
    expect(configCompileErrors(join(dir, "kestrel.config.ts"))).toEqual([]);

    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);
  }, 60_000);

  it("llms.siteUrl in presetModuleConfig keeps the project from loading until fix --write --yes removes it; the same run applies the fixes that need the loaded project, and it boots", async () => {
    const dir = await prepare("site-2.0-dependents");
    const { writeFileSync } = await import("node:fs");
    const configFile = join(dir, "kestrel.config.ts");
    const original = readFileSync(configFile, "utf8");
    const bootstrap = '  bootstrap: { username: "admin", passwordHash: adminPasswordHash() },\n});';
    expect(original).toContain(bootstrap);
    writeFileSync(configFile, original.replace(bootstrap, '  bootstrap: { username: "admin", passwordHash: adminPasswordHash() },\n  llms: { siteUrl: "https://www.example.org" },\n});'));

    const before = await check(dir);
    expect(before.tiers.load).toBe("not-run");
    const llmsSiteUrl = before.findings.find((f) => f.rule === "preset/llms-site-url");
    expect(llmsSiteUrl).toMatchObject({ severity: "error", fix: { kind: "auto" } });
    expect(llmsSiteUrl?.suggestion).toContain('"https://www.example.org"');
    expect(llmsSiteUrl?.message).toContain("NUXT_PUBLIC_SITE_URL");

    await fixWriteYes(dir);
    const config = readFileSync(configFile, "utf8");
    expect(config).not.toContain("siteUrl");
    expect(config).not.toContain('"delivery.exportLlms"');
    expect(config).toContain('{ atomic: ["content.set:settings"] }, "events.emit:settings.updated", "events.relay"');
    expect(await realPresetError(dir)).toBeUndefined();

    const after = await check(dir);
    expect(after.tiers.load).toBe("done");
    expect(after.findings.some((f) => f.rule === "preset/llms-site-url")).toBe(false);
    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);
  }, 120_000);

  it("an override of setSettings that keeps its emit and still runs delivery.exportLlms loses that step with fix --write --yes, and the fixed project boots", async () => {
    const dir = await prepare("site-2.0-dependents");
    const { writeFileSync } = await import("node:fs");
    const configFile = join(dir, "kestrel.config.ts");
    const original = readFileSync(configFile, "utf8");
    const inline = '"validate.check:settings.navigation", "content.set:settings", "delivery.exportLlms"]';
    expect(original).toContain(inline);
    writeFileSync(configFile, original.replace(inline, '"validate.check:settings.navigation", { atomic: ["content.set:settings"] }, "events.emit:settings.updated", "events.relay", "delivery.exportLlms"]'));

    const before = await check(dir);
    const settingsLlms = before.findings.find((f) => f.rule === "preset/settings-llms");
    expect(settingsLlms).toMatchObject({ severity: "error", fix: { kind: "auto" } });

    await fixWriteYes(dir);
    const config = readFileSync(configFile, "utf8");
    expect(config).toContain('{ atomic: ["content.set:settings"] }, "events.emit:settings.updated", "events.relay"]');
    expect(config).not.toContain("delivery.exportLlms");
    expect(config).not.toContain("delivery.requestIndexes");
    expect(await realPresetError(dir)).toBeUndefined();

    const project = await loadProject(dir);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);
  }, 90_000);

  const eventPipelines = ["generateImageVariants", "publishPage", "unpublishPage", "reassignRevisionAuthor", "pageDependents", "mediaDependents", "syncPublicMedia"];

  async function fixWriteSwitchingToQueue(dir: string, pipelines: readonly string[] = eventPipelines): Promise<void> {
    const answersFile = join(dir, "answers.json");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(answersFile, JSON.stringify({ "switch-to-queue": "yes", ...Object.fromEntries(pipelines.map((p) => [`idempotent:${p}`, "yes"])) }));
    await runUpgradeCli(["fix", "--root", dir, "--write", "--yes", "--answers", answersFile], runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: () => undefined, stderr: () => undefined }));
  }

  const emitInGroup = '{ atomic: ["content.set:settings", "events.emit:settings.updated"] }, "events.relay"';

  it("one fix --write run that also switches to the queue writes one dependencies key with queue renders and the settings emit inside the write's group, and the real definePreset() accepts it", async () => {
    const dir = await prepare("site-2.0-dependents");
    await fixWriteSwitchingToQueue(dir);

    expect(readFileSync(join(dir, "shared", "model.ts"), "utf8")).toMatch(/"eventsQueue"/);
    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config.match(/dependencies:/g)).toHaveLength(1);
    expect(config).toContain('dependencies: { render: "events", rendererReadsDocument: true, maxAgeSeconds: 86400, maxAttempts: 5, backoffSeconds: [5, 30, 120, 600] }');
    expect(config).toContain(emitInGroup);
    expect(config).not.toContain('"delivery.exportLlms"');
    expect(configCompileErrors(join(dir, "kestrel.config.ts"))).toEqual([]);
    expect(await realPresetError(dir)).toBeUndefined();
  }, 60_000);

  it("a switch to the queue on a later run moves the emit fix --write placed for the inline delivery into the write's group, and a further run changes nothing", async () => {
    const dir = await prepare("site-2.0-dependents");
    await fixWriteYes(dir);
    expect(readFileSync(join(dir, "kestrel.config.ts"), "utf8")).toContain('{ atomic: ["content.set:settings"] }, "events.emit:settings.updated", "events.relay"');

    await fixWriteSwitchingToQueue(dir, [...eventPipelines, "settingsDependents"]);
    const switched = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(switched).toContain(emitInGroup);
    expect(await realPresetError(dir)).toBeUndefined();

    await fixWriteYes(dir);
    expect(readFileSync(join(dir, "kestrel.config.ts"), "utf8")).toBe(switched);
  }, 90_000);
});

describe("site-2.0-hand-written-direct (a literal events-direct entry and package.json dependency, not yet on the queue)", () => {
  it("switching to the queue verifies (answerable by --yes), rewrites the literal entry once and swaps package.json's dependency once", async () => {
    const dir = await prepare("site-2.0-hand-written-direct");
    await fixWriteYes(dir); // pass 1: unblocks the project's own load (range bumps, sanitizeSvg)

    const beforeReport = await check(dir);
    const offer = beforeReport.findings.find((f) => f.rule === "offer/event-queue");
    expect(offer?.fix).toMatchObject({ kind: "ask", question: "switch-to-queue", defaultValue: "no" });

    const beforePkg = readPackage(dir);
    expect(beforePkg.dependencies).toHaveProperty("@michaelthielemann/kestrel-events-direct");
    expect(beforePkg.dependencies).not.toHaveProperty("@michaelthielemann/kestrel-events-queue");

    const answersFile = join(dir, "answers.json");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(answersFile, JSON.stringify({ "switch-to-queue": "yes" }));
    const lines: string[] = [];
    await runUpgradeCli(
      ["fix", "--root", dir, "--write", "--yes", "--answers", answersFile],
      runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) }),
    );
    expect(lines).toContain("wrote package.json");
    await fixWriteYes(dir);

    const pkg = readPackage(dir);
    expect(pkg.dependencies).toHaveProperty("@michaelthielemann/kestrel-events-queue");
    expect(pkg.dependencies).not.toHaveProperty("@michaelthielemann/kestrel-events-direct");

    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config).not.toContain('{ use: "@michaelthielemann/kestrel-events-direct"');
    expect(config.match(/kestrel-events-queue/g)).toHaveLength(1);
    expect(await realPresetError(dir)).toBeUndefined();
    expect(configCompileErrors(join(dir, "kestrel.config.ts"))).toEqual([]);

    const project = await loadProject(dir);
    expect(project.input.modules.filter((m) => m.name === "events/queue")).toHaveLength(1);
    expect(project.input.modules.some((m) => m.name === "events/direct")).toBe(false);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);

    const status = await bootAndLogin({ ...project.input, root: dir });
    expect(status).toBe(200);
  }, 90_000);
});

describe("site-2.0-hand-written-direct-shared-features (the same literal events-direct entry, but presetModuleConfig() and definePreset() share one features list)", () => {
  it("switching to the queue removes the literal entry instead of renaming it: presetModuleConfig() already supplies events-queue once features has it, so renaming would list the module twice", async () => {
    const dir = await prepare("site-2.0-hand-written-direct-shared-features");
    await fixWriteYes(dir); // pass 1: unblocks the project's own load (range bumps, sanitizeSvg)

    const beforeReport = await check(dir);
    const offer = beforeReport.findings.find((f) => f.rule === "offer/event-queue");
    expect(offer?.fix).toMatchObject({ kind: "ask", question: "switch-to-queue", defaultValue: "no" });

    const beforePkg = readPackage(dir);
    expect(beforePkg.dependencies).toHaveProperty("@michaelthielemann/kestrel-events-direct");
    expect(beforePkg.dependencies).not.toHaveProperty("@michaelthielemann/kestrel-events-queue");

    const answersFile = join(dir, "answers.json");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(answersFile, JSON.stringify({ "switch-to-queue": "yes" }));
    const exitCode = await runUpgradeCli(
      ["fix", "--root", dir, "--write", "--yes", "--answers", answersFile],
      runOptionsWithMajor6({ plugins: [createLayerPlugin()], stdout: () => undefined, stderr: () => undefined }),
    );
    expect(exitCode).toBe(0);

    const pkg = readPackage(dir);
    expect(pkg.dependencies).toHaveProperty("@michaelthielemann/kestrel-events-queue");
    expect(pkg.dependencies).not.toHaveProperty("@michaelthielemann/kestrel-events-direct");

    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config).not.toContain('{ use: "@michaelthielemann/kestrel-events-direct"');
    expect(config.match(/"@michaelthielemann\/kestrel-events-queue"/g)).toBeNull();
    expect(await realPresetError(dir)).toBeUndefined();
    expect(configCompileErrors(join(dir, "kestrel.config.ts"))).toEqual([]);

    const project = await loadProject(dir);
    expect(project.input.config.modules.filter((m) => m.use === "@michaelthielemann/kestrel-events-queue")).toHaveLength(1);
    expect(project.input.modules.filter((m) => m.name === "events/queue")).toHaveLength(1);
    expect(project.input.modules.some((m) => m.name === "events/direct")).toBe(false);
    const box = sandboxBootInput(project.input, { dir });
    const bootCheck = await checkBoot(box.input, { setup: box.setup });
    expect(bootCheck.errors).toEqual([]);

    const status = await bootAndLogin({ ...project.input, root: dir });
    expect(status).toBe(200);
  }, 90_000);
});

describe("the real definePreset() after fix --write on hand-written queue lists built from presetModuleConfig()", () => {
  it("site-2.0-own-pipelines: two passes leave a project the real definePreset() accepts", async () => {
    const dir = await prepare("site-2.0-own-pipelines");
    await fixWriteYes(dir);
    await fixWriteYes(dir);
    expect(readFileSync(join(dir, "kestrel.config.ts"), "utf8")).toContain('dependencies: { render: "events", rendererReadsDocument: true');
    expect(await realPresetError(dir)).toBeUndefined();
  }, 90_000);

  it("site-2.0-double-publish: two passes fix the render mode; what the real definePreset() still refuses is the atomic group around a write window holding the consumer's own step, which the tool deliberately leaves to the user", async () => {
    const dir = await prepare("site-2.0-double-publish");
    await fixWriteYes(dir);
    await fixWriteYes(dir);
    expect(readFileSync(join(dir, "kestrel.config.ts"), "utf8")).toContain('dependencies: { render: "events", rendererReadsDocument: true');
    expect(await realPresetError(dir)).toContain('override for "deletePage" drops the atomic group');

    const report = await check(dir);
    const group = report.findings.find((f) => f.rule === "preset/override-group" && f.where.pipeline === "deletePage");
    expect(group?.fix.kind).toBe("ask");
    expect(report.findings.some((f) => f.message.includes("render-mode") || f.message.includes('dependencies.render "events"'))).toBe(false);
  }, 120_000);
});

describe("site-2.0-news (a 2.x page-like news collection next to pages)", () => {
  it("fix --write --yes mounts news and lets anonymous callers read it, so its documents keep their public paths", async () => {
    const dir = await prepare("site-2.0-news");
    await fixWriteYes(dir);
    await fixWriteYes(dir);
    const model = readFileSync(join(dir, "shared", "model.ts"), "utf8");
    expect(model).toMatch(/news: \{\n\s*kind: "multi",\n\s*mount: true,/);
    expect(readFileSync(join(dir, "kestrel.config.ts"), "utf8")).toContain('"news.read"');
    expect(await realPresetError(dir)).toBeUndefined();
    const report = await check(dir);
    expect(report.findings.some((f) => f.rule === "model/page-like-mount")).toBe(false);
  }, 120_000);
});

describe("site-2.0-prefixed (shared/model has prefixPrimary = true)", () => {
  it("fix --write --yes passes homeSlug and prefixPrimary from shared/model, so the project boots with matching URLs", async () => {
    const dir = await prepare("site-2.0-prefixed");
    await fixWriteYes(dir);
    const config = readFileSync(join(dir, "kestrel.config.ts"), "utf8");
    expect(config).toMatch(/import \{ contentModel, contentTypes, features, homeSlug, prefixPrimary \} from "\.\/shared\/model";/);
    expect(config).toMatch(/presetModuleConfig\(\{[\s\S]*homeSlug,[\s\S]*prefixPrimary,[\s\S]*\}\);/);
    expect(config).not.toMatch(/definePreset\(\{[^)]*homeSlug[^)]*\}\)/);
    expect(await realPresetError(dir)).toBeUndefined();
    const project = await loadProject(dir);
    const { siteModelProblem } = await import("../../server/utils/site-model");
    expect(siteModelProblem(project.input.config.modules, { prefixPrimary: true, homeSlug: "home" })).toBeUndefined();
    const report = await check(dir);
    expect(report.findings.some((f) => f.rule === "preset/site-model-options")).toBe(false);
  }, 120_000);

});
