import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";
import { describe, expect, it } from "vitest";
import { contentTypes } from "../../../playground/shared/model";
import fieldTypes from "../../../playground/shared/field-types";
import { checkPreset, definePreset, hiddenBlockFields, presetModuleConfig, presetTransferConfig, transferQueueConfig, withTransferRights } from "./index";
import type { CollectionModel, Feature, ModuleEntry, PresetEntry } from "./index";
import type { PresetStep } from "../module-registry";
import { withTransferPipelines } from "./transfer";

type ProjectStep = PresetStep | "project.narrow";

const TRANSFER = "@michaelthielemann/kestrel-transfer-default";
const QUEUE = "@michaelthielemann/kestrel-events-queue";
const FEATURES: Feature[] = ["references", "redirects", "images", "eventsQueue", "transfer"];

interface ModulesExtra {
  eventsQueue?: { maxAttempts: number };
  roles?: Record<string, string[]>;
  overrides?: Partial<Record<string, Record<string, unknown>>>;
  blockFields?: Record<string, string[]>;
}

function modulesFor(features: readonly Feature[], extra: ModulesExtra = {}): ModuleEntry[] {
  return presetModuleConfig({
    dataDir: "/tmp/kestrel-transfer-config",
    blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: "/tmp/kestrel-transfer-config/blobs" } },
    model: { locales: ["de", "en"], defaultLocale: "de", types: contentTypes },
    features,
    fieldTypes,
    roles: { roles: extra.roles ?? { admin: ["*"], editor: ["pages.*"] }, anonymous: ["pages.read", "blog.read", "media.read"] },
    bootstrap: { username: "admin", passwordHash: "x" },
    ...(extra.eventsQueue === undefined ? {} : { eventsQueue: extra.eventsQueue }),
    ...(extra.overrides === undefined ? {} : { overrides: extra.overrides }),
    ...(extra.blockFields === undefined ? {} : { transfer: { blockFields: extra.blockFields } }),
  });
}

function configOf(modules: readonly ModuleEntry[], use: string): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === use);
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry);
  return typeof config === "object" && config !== null ? { ...config } : {};
}

function codes(features: readonly Feature[], modules: readonly { use: string; config?: unknown }[]): { problems: string[]; warnings: string[] } {
  const { problems, warnings } = checkPreset({ modules, features, collections: contentTypes, fieldTypes, unlimitedLogin: true });
  return { problems: problems.map((problem) => problem.code), warnings: warnings.map((warning) => warning.code) };
}

describe("presetTransferConfig", () => {
  it("names an import route per save pipeline and an export route per admin read of every collection, media and users", () => {
    const { routes, exports } = presetTransferConfig({ features: FEATURES, collections: contentTypes });
    expect(routes).toEqual([
      { pipeline: "importSetSettings", save: "setSettings", kind: "set", collection: "settings" },
      { pipeline: "importSetRedirects", save: "setRedirects", kind: "set", collection: "redirects" },
      { pipeline: "importCreatePage", save: "createPage", kind: "create", collection: "pages" },
      { pipeline: "importUpdatePage", save: "updatePage", kind: "update", collection: "pages" },
      { pipeline: "importCreateBlog", save: "createBlog", kind: "create", collection: "blog" },
      { pipeline: "importUpdateBlog", save: "updateBlog", kind: "update", collection: "blog" },
      { pipeline: "importCreateTeam", save: "createTeam", kind: "create", collection: "team" },
      { pipeline: "importUpdateTeam", save: "updateTeam", kind: "update", collection: "team" },
      { pipeline: "importCreateDepartments", save: "createDepartments", kind: "create", collection: "departments" },
      { pipeline: "importUpdateDepartments", save: "updateDepartments", kind: "update", collection: "departments" },
      { pipeline: "importMedia", save: "uploadMedia", kind: "upload" },
      { pipeline: "importMediaDetails", save: "updateMedia", kind: "details" },
      { pipeline: "importMediaFraming", save: "setMediaFraming", kind: "framing" },
      { pipeline: "importUser", save: "createUser", kind: "user" },
      { pipeline: "importUpdateUser", save: "updateUser", kind: "updateUser" },
      { pipeline: "importActivateUser", save: "activateUser", kind: "activateUser" },
      { pipeline: "importDeactivateUser", save: "deactivateUser", kind: "deactivateUser" },
    ]);
    expect(exports).toEqual([
      { pipeline: "exportSettings", read: "getAnySettings", area: "content", collection: "settings" },
      { pipeline: "exportRedirects", read: "getRedirects", area: "content", collection: "redirects" },
      { pipeline: "exportPages", read: "listAllPages", area: "content", collection: "pages" },
      { pipeline: "exportBlog", read: "listAllBlog", area: "content", collection: "blog" },
      { pipeline: "exportTeam", read: "listAllTeam", area: "content", collection: "team" },
      { pipeline: "exportDepartments", read: "listAllDepartments", area: "content", collection: "departments" },
      { pipeline: "exportMediaItems", read: "listMedia", area: "media" },
      { pipeline: "exportUsers", read: "listUsers", area: "users" },
    ]);
  });

  it("leaves the framing out without images and the redirects out without their feature", () => {
    const { routes, exports } = presetTransferConfig({ features: ["eventsQueue", "transfer"], collections: contentTypes });
    expect(routes.map((route) => route.pipeline)).not.toContain("importMediaFraming");
    expect(routes.map((route) => route.pipeline)).not.toContain("importSetRedirects");
    expect(exports.map((route) => route.pipeline)).not.toContain("exportRedirects");
  });

  it("passes the block fields of presetModuleConfig's transfer option on to the export routes", () => {
    const exports = configOf(modulesFor(FEATURES, { blockFields: { pages: ["body"] } }), TRANSFER).exports;
    expect(exports).toContainEqual({ pipeline: "exportPages", read: "listAllPages", area: "content", collection: "pages", blockFields: ["body"] });
  });

  it("names the fields every public read leaves hidden blocks out of as block fields when the transfer option names none", () => {
    const exports = configOf(modulesFor(FEATURES), TRANSFER).exports;
    expect(exports).toContainEqual({ pipeline: "exportPages", read: "listAllPages", area: "content", collection: "pages", blockFields: ["body"] });
    expect(exports).toContainEqual({ pipeline: "exportSettings", read: "getAnySettings", area: "content", collection: "settings" });
  });

  it("names the block fields a collection is given, and none otherwise", () => {
    const { exports } = presetTransferConfig({ features: FEATURES, collections: contentTypes, blockFields: { pages: ["body"], blog: [] } });
    expect(exports.find((route) => route.collection === "pages")?.blockFields).toEqual(["body"]);
    expect(exports.find((route) => route.collection === "blog")).not.toHaveProperty("blockFields");
  });
});

describe("transferQueueConfig", () => {
  it("puts every import, check and export pipeline in the transfer lane and asks for one attempt more than the module makes", () => {
    const config = transferQueueConfig({ routes: [{ pipeline: "importCreatePage", save: "createPage", kind: "create", collection: "pages" }], exports: [{ pipeline: "exportPages", read: "listAllPages", area: "content", collection: "pages" }] });
    expect(config).toEqual({ lanes: { transfer: ["importCreatePage", "checkCreatePage", "exportPages"] }, maxAttempts: 4 });
    expect(transferQueueConfig({ routes: [], maxAttempts: 6 }).maxAttempts).toBe(7);
  });
});

describe("withTransferRights", () => {
  it("grants both transfer permissions to the named roles that lack them and leaves every other role alone", () => {
    expect(withTransferRights({ admin: ["pages.*"], owner: ["*"], editor: ["pages.*"] }, ["admin", "owner"])).toEqual({ admin: ["pages.*", "transfer.export", "transfer.import"], owner: ["*"], editor: ["pages.*"] });
    expect(withTransferRights({ admin: ["transfer.*"] }, ["admin"])).toEqual({ admin: ["transfer.*"] });
  });
});

describe("presetModuleConfig with the transfer feature", () => {
  it("configures the transfer module, its queue lane, the richtext links of the reference index and the administrators' rights", () => {
    const modules = modulesFor(FEATURES, { roles: { admin: ["pages.*", "users.*"], editor: ["pages.*"] } });
    expect(configOf(modules, TRANSFER)).toEqual(presetTransferConfig({ features: FEATURES, collections: contentTypes, blockFields: hiddenBlockFields({ collections: contentTypes }) }));
    expect(configOf(modules, QUEUE).lanes).toMatchObject(transferQueueConfig(presetTransferConfig({ features: FEATURES, collections: contentTypes })).lanes);
    expect(configOf(modules, "@michaelthielemann/kestrel-references-default").richtextLinks).toBe(true);
    expect(configOf(modules, "@michaelthielemann/kestrel-authz-roles").roles).toEqual({ admin: ["pages.*", "users.*", "transfer.export", "transfer.import"], editor: ["pages.*"] });
  });

  it("raises the queue's attempts above the transfer module's, also when an override raises those", () => {
    expect(configOf(modulesFor(FEATURES), QUEUE)).not.toHaveProperty("maxAttempts");
    expect(configOf(modulesFor(FEATURES, { eventsQueue: { maxAttempts: 3 } }), QUEUE).maxAttempts).toBe(4);
    const raised = modulesFor(FEATURES, { overrides: { [TRANSFER]: { maxAttempts: 6 } } });
    expect(configOf(raised, QUEUE).maxAttempts).toBe(7);
    expect(codes(FEATURES, raised).problems).toEqual([]);
  });

  it("reads the settings export through getSettings without its link resolution, narrowed as getSettings is", () => {
    const getSettings: PresetEntry<ProjectStep>[] = ["authn.identifyUser", "authz.require:settings.read", "content.get:settings", "site.resolveLinks:settings?home=home", "project.narrow"];
    const preset = definePreset<Record<string, CollectionModel>, ProjectStep>({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, overrides: { getSettings } });
    expect(preset.pipelines.find((pipeline) => pipeline.name === "getAnySettings")?.steps).toEqual(["authn.identifyUser", "authz.require:settings.read", "content.get:settings", "project.narrow"]);
    const without = definePreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, exclude: ["getSettings"] });
    expect(without.pipelines.map((pipeline) => pipeline.name)).not.toContain("getAnySettings");
  });

  it("composes without a problem or a warning", () => {
    expect(codes(FEATURES, modulesFor(FEATURES))).toEqual({ problems: [], warnings: [] });
  });

  it("adds nothing without the feature", () => {
    const modules = modulesFor(["references", "eventsQueue"]);
    expect(modules.some((entry) => entry.use === TRANSFER)).toBe(false);
    expect(configOf(modules, "@michaelthielemann/kestrel-references-default")).not.toHaveProperty("richtextLinks");
    expect(configOf(modules, QUEUE).lanes).toEqual({});
  });
});

describe("checkPreset with the transfer feature", () => {
  it("refuses the feature without the event queue", () => {
    const modules = modulesFor(FEATURES.filter((feature) => feature !== "eventsQueue"));
    expect(codes(FEATURES.filter((feature) => feature !== "eventsQueue"), modules).problems).toContain("preset/transfer-needs-events-queue");
  });

  it("refuses a queue that runs a derived pipeline in no lane", () => {
    const modules = modulesFor(FEATURES).map((entry) => (entry.use === QUEUE ? { use: QUEUE, config: { lanes: { variants: ["generateImageVariants"] } } } : entry));
    expect(codes(FEATURES, modules).problems).toContain("preset/transfer-lane");
  });

  it("refuses a queue that an override makes give up no later than the transfer module", () => {
    expect(codes(FEATURES, modulesFor(FEATURES, { overrides: { [QUEUE]: { maxAttempts: 3 } } })).problems).toContain("preset/transfer-attempts");
    expect(codes(FEATURES, modulesFor(FEATURES, { overrides: { [QUEUE]: { maxAttempts: 4 } } })).problems).not.toContain("preset/transfer-attempts");
  });

  it("refuses a save or read pipeline with a step that reads the request, which an import or export run does not have", () => {
    const createPage: PresetEntry<PresetStep>[] = ["authn.requireUser", "authz.require:pages.write", "ratelimit.check:login", { atomic: ["content.create:pages"] }];
    const { problems } = checkPreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, overrides: { createPage } });
    const refused = problems.filter((problem) => problem.code === "preset/transfer-request-bound");
    expect(refused.map((problem) => problem.pipeline)).toEqual(["createPage"]);
    expect(refused[0]?.message).toContain("ratelimit.check:login reads ip");
  });

  it("refuses a transfer prefix a public prefix overlaps", () => {
    const modules = modulesFor(FEATURES).map((entry) => (entry.use === TRANSFER ? { ...entry, config: { prefix: "site/transfer/" } } : entry));
    expect(codes(FEATURES, modules).problems).toContain("preset/private-prefix-public");
  });

  it("warns when no role holds a transfer permission and when the reference index skips richtext links", () => {
    const modules = modulesFor(FEATURES).map((entry) => {
      if (entry.use === "@michaelthielemann/kestrel-authz-roles") return { ...entry, config: { roles: { admin: ["pages.*"] } } };
      if (entry.use === "@michaelthielemann/kestrel-references-default") return { ...entry, config: { richtextLinks: false } };
      return entry;
    });
    expect(codes(FEATURES, modules).warnings).toEqual(["preset/transfer-no-role", "preset/transfer-no-role", "preset/transfer-richtext-links"]);
  });

  it("reads, lists, reports and cancels import jobs through the import steps and exports through the export steps", () => {
    const preset = definePreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true });
    const steps = (name: string): readonly unknown[] => preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [];
    expect(steps("readTransferJob")).toContain("transfer.readJob:import");
    expect(steps("readTransferReport")).toContain("transfer.readReport:import");
    expect(steps("cancelTransferJob")).toContain("transfer.cancelJob:import");
    expect(steps("readTransferExport")).toContain("transfer.readJob:export");
    expect(steps("cancelTransferExport")).toContain("transfer.cancelJob:export");
    expect(steps("readTransferExportReport")).toEqual(expect.arrayContaining(["authn.requireUser", "authz.require:transfer.export", "transfer.readReport:export"]));
    expect(steps("readRunningTransferJobs")).toEqual(expect.arrayContaining(["authz.require:transfer.import", "transfer.readRunning:import"]));
    expect(steps("readRunningTransferExports")).toEqual(expect.arrayContaining(["authz.require:transfer.export", "transfer.readRunning:export"]));
    expect(steps("describeTransferExport")).toEqual(expect.arrayContaining(["authz.require:transfer.export", "transfer.describeExport"]));
    const running: [string, string][] = [["readRunningTransferJobs", "transfer.readRunning:import"], ["readRunningTransferExports", "transfer.readRunning:export"]];
    for (const [name, step] of running) {
      expect(steps(name).indexOf("authn.requireUser")).toBeGreaterThanOrEqual(0);
      expect(steps(name).indexOf("authn.requireUser")).toBeLessThan(steps(name).indexOf(step));
    }
    const unscoped = new Set(["transfer.job", "transfer.report", "transfer.cancel", "transfer.running"]);
    expect(preset.pipelines.filter((pipeline) => pipeline.steps.some((step) => typeof step === "string" && unscoped.has(step))).map((pipeline) => pipeline.name)).toEqual([]);
  });

  it("refuses an override of a transfer route that runs a step serving both kinds of job, and names the scoped one", () => {
    const readTransferJob: PresetEntry<PresetStep>[] = ["authn.requireUser", "authz.require:transfer.import", "transfer.job"];
    const cancelTransferExport: PresetEntry<PresetStep>[] = ["authn.requireUser", "authz.require:transfer.export", "transfer.cancel", "events.emit:transfer.cancelled"];
    const readRunningTransferJobs: PresetEntry<PresetStep>[] = ["authn.requireUser", "authz.require:transfer.import", "transfer.running"];
    const { problems } = checkPreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, overrides: { readTransferJob, cancelTransferExport, readRunningTransferJobs } });
    const refused = problems.filter((problem) => problem.code === "preset/transfer-unscoped-step");
    expect(refused.map((problem) => problem.pipeline)).toEqual(["readTransferJob", "cancelTransferExport", "readRunningTransferJobs"]);
    expect(refused[0]?.message).toContain('"transfer.readJob:import"');
    expect(refused[1]?.message).toContain('"transfer.cancelJob:export"');
    expect(refused[2]?.message).toContain('"transfer.readRunning:import"');
  });

  it("accepts an override of a transfer route that keeps the scoped step", () => {
    const readTransferReport: PresetEntry<PresetStep>[] = ["authn.requireUser", "authz.require:transfer.import", "transfer.readReport:import"];
    const { problems } = checkPreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, overrides: { readTransferReport } });
    expect(problems.map((problem) => problem.code)).not.toContain("preset/transfer-unscoped-step");
  });

  it("warns that an override of getAnySettings is replaced by the steps of getSettings", () => {
    const getAnySettings: PresetEntry<PresetStep>[] = ["authn.requireUser", "authz.require:settings.manage", "content.get:settings"];
    const { warnings } = checkPreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, overrides: { getAnySettings } });
    expect(warnings.map((warning) => [warning.code, warning.pipeline])).toEqual([["preset/transfer-settings-read-override", "getAnySettings"]]);
    expect(warnings[0]?.hint).toContain('override "getSettings"');
  });

  it("records a finished transfer in the audit trail with the user the module names", () => {
    const features: Feature[] = [...FEATURES, "audit"];
    const preset = definePreset({ modules: modulesFor(features), features, collections: contentTypes, fieldTypes, unlimitedLogin: true });
    expect(preset.pipelines.find((pipeline) => pipeline.name === "auditFinishedTransfers")?.steps).toEqual(["audit.recordModuleEvent:userId"]);
    expect(preset.triggers).toContainEqual({ event: "transfer.finished", pipeline: "auditFinishedTransfers" });
    const without = definePreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true });
    expect(without.pipelines.map((pipeline) => pipeline.name)).not.toContain("auditFinishedTransfers");
  });

  it("names a route whose save pipeline the preset excludes", () => {
    const { warnings } = checkPreset({ modules: modulesFor(FEATURES), features: FEATURES, collections: contentTypes, fieldTypes, unlimitedLogin: true, exclude: ["deactivateUser"] });
    expect(warnings.map((warning) => [warning.code, warning.pipeline])).toEqual([["preset/transfer-source-missing", "importDeactivateUser"]]);
  });
});

describe("withTransferPipelines", () => {
  const save = [
    definePipeline({ name: "createPage", steps: ["authn.requireUser", "authz.require:pages.write", { atomic: ["content.create:pages"] }] }),
    definePipeline({ name: "listAllPages", steps: ["authn.requireUser", "authz.require:pages.manage", "content.list:pages"] }),
  ];
  const routes = [
    { pipeline: "importCreatePage", save: "createPage", kind: "create" as const, collection: "pages" },
    { pipeline: "importUpdatePage", save: "updatePage", kind: "update" as const, collection: "pages" },
  ];
  const exports = [{ pipeline: "exportPages", read: "listAllPages", area: "content" as const, collection: "pages" }];
  const definitions = [{ name: "authz/roles" }, { name: "transfer/default" }];

  it("builds a booted getAnySettings anew from the booted getSettings when an export reads it", () => {
    const settings = [
      definePipeline({ name: "getSettings", steps: ["authn.identifyUser", "authz.require:settings.read", "content.get:settings", "site.resolveLinks:settings?home=home", "project.narrow"] }),
      definePipeline({ name: "getAnySettings", steps: ["authn.requireUser", "authz.require:settings.manage", "content.get:settings"] }),
    ];
    const settingsExport = [{ pipeline: "exportSettings", read: "getAnySettings", area: "content" as const, collection: "settings" }];
    const result = withTransferPipelines({ modules: [{ use: TRANSFER, config: { routes: [], exports: settingsExport } }], triggers: [], pipelines: settings }, definitions);
    expect(result.pipelines.find((pipeline) => pipeline.name === "getAnySettings")?.steps).toEqual(["authn.identifyUser", "authz.require:settings.read", "content.get:settings", "project.narrow"]);
    expect(result.pipelines.find((pipeline) => pipeline.name === "exportSettings")?.steps).toContain("project.narrow");
  });

  it("imports the texts of a medium with the step that keeps what somebody typed", () => {
    const update = [definePipeline({ name: "updateMedia", steps: ["authn.requireUser", "authz.require:media.write", "media.expectTexts", "media.update", "events.emit:media.updated"] })];
    const result = withTransferPipelines({ modules: [{ use: TRANSFER, config: { routes: [{ pipeline: "importMediaDetails", save: "updateMedia", kind: "details" }], exports: [] } }], triggers: [], pipelines: update }, definitions);
    expect(result.pipelines.find((pipeline) => pipeline.name === "importMediaDetails")?.steps).toEqual(["transfer.loadEntry:importMediaDetails", "authn.identifyActor", "authz.require:media.write", "media.importTexts", "events.emit:media.updated"]);
  });

  it("imports the framing of an image with the step that keeps one somebody set", () => {
    const framed = [definePipeline({ name: "setMediaFraming", steps: ["authn.requireUser", "authz.require:media.write", "images.expectFraming", "images.setFraming", "images.generate"] })];
    const result = withTransferPipelines({ modules: [{ use: TRANSFER, config: { routes: [{ pipeline: "importMediaFraming", save: "setMediaFraming", kind: "framing" }], exports: [] } }], triggers: [], pipelines: framed }, definitions);
    expect(result.pipelines.find((pipeline) => pipeline.name === "importMediaFraming")?.steps).toEqual(["transfer.loadEntry:importMediaFraming", "authn.identifyActor", "authz.require:media.write", "images.importFraming", "images.generate"]);
  });

  it("returns everything as given without a transfer module", () => {
    const wiring = { modules: [{ use: QUEUE, config: {} }], triggers: [], pipelines: save };
    expect(withTransferPipelines(wiring, definitions)).toBe(wiring);
  });

  it("derives from the final list, a project's own replacement included, and adds the event triggers", () => {
    const own = [definePipeline({ name: "createPage", steps: ["authn.requireUser", "authz.require:pages.write", "project.stamp", { atomic: ["content.complete:pages?status=published&initial=draft&origin=new", "content.create:pages"] }] }), save[1]!];
    const result = withTransferPipelines({ modules: [{ use: TRANSFER, config: { routes: routes.slice(0, 1), exports } }], triggers: [], pipelines: own }, definitions);
    expect(result.pipelines.find((pipeline) => pipeline.name === "importCreatePage")?.steps).toEqual(["transfer.loadEntry:importCreatePage", "authn.identifyActor", "authz.require:pages.write", "project.stamp", { atomic: ["content.complete:pages?status=published&initial=draft&origin=import", "content.createWithId:pages?origin=import", "transfer.recordWrite"] }]);
    expect(result.pipelines.find((pipeline) => pipeline.name === "checkCreatePage")?.steps).toEqual(["transfer.loadEntry:importCreatePage", "authn.identifyActor", "authz.require:pages.write", "content.planImport:pages?origin=new", "content.planComplete:pages?status=published&initial=draft", "transfer.recordCheck:importCheck,importGaps"]);
    expect(result.triggers).toEqual([
      { event: "transfer.importCreatePage.scheduled", pipeline: "importCreatePage" },
      { event: "transfer.checkCreatePage.scheduled", pipeline: "checkCreatePage" },
      { event: "transfer.exportPages.scheduled", pipeline: "exportPages" },
    ]);
  });

  it("leaves a derived route out of the module and its lane when its save pipeline is not booted, and keeps a written one for the module to refuse", () => {
    const derivedEntry = { use: TRANSFER, defaults: { from: "preset", values: { routes, exports } } };
    const queue = { use: QUEUE, defaults: { from: "preset", values: { lanes: { variants: ["generateImageVariants"], ...transferQueueConfig({ routes, exports }).lanes } } } };
    const result = withTransferPipelines({ modules: [derivedEntry, queue], triggers: [], pipelines: save }, definitions);
    expect(effectiveModuleConfig(result.modules[0]!)).toEqual({ routes: routes.slice(0, 1), exports });
    expect(effectiveModuleConfig(result.modules[1]!)).toEqual({ lanes: { variants: ["generateImageVariants"], transfer: ["importCreatePage", "checkCreatePage", "exportPages"] } });
    expect(result.pipelines.map((pipeline) => pipeline.name)).not.toContain("importUpdatePage");

    const written = withTransferPipelines({ modules: [{ use: TRANSFER, config: { routes, exports } }], triggers: [], pipelines: save }, definitions);
    expect(effectiveModuleConfig(written.modules[0]!)).toEqual({ routes, exports });
  });
});

describe("the transfer feature with the audit option recordChanges", () => {
  const features: Feature[] = ["redirects", "eventsQueue", "transfer", "audit"];
  const pipelinesFor = (audit: { recordChanges: boolean } | undefined) => {
    const modules = modulesFor(features);
    const preset = definePreset({ modules, features, collections: contentTypes, fieldTypes, ...(audit === undefined ? {} : { audit }) });
    const wired = withTransferPipelines({ modules, triggers: preset.triggers, pipelines: preset.pipelines }, [{ name: "authz/roles" }, { name: "transfer/default" }]);
    const stepsOf = (name: string) => (wired.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? []).flatMap((step) => (typeof step === "string" ? [step] : step.atomic));
    return { stepsOf, triggers: wired.triggers };
  };

  it("lets the import of settings, redirects and accounts emit the events the audit records, with the importing account as actor", () => {
    const { stepsOf, triggers } = pipelinesFor({ recordChanges: true });
    expect(stepsOf("importSetSettings")).toContain("events.emit:settings.updated");
    expect(stepsOf("importSetRedirects")).toContain("events.emit:redirects.updated");
    expect(stepsOf("importUpdateUser")).toContain("events.emit:user.updated?with=result");
    expect(stepsOf("importSetSettings")).toContain("authn.identifyActor");
    expect(triggers).toContainEqual({ event: "settings.updated", pipeline: "auditSettings" });
    expect(triggers).toContainEqual({ event: "redirects.updated", pipeline: "auditRedirects" });
  });

  it("keeps an import the same as without the option while it is off", () => {
    const off = pipelinesFor({ recordChanges: false });
    const bare = pipelinesFor(undefined);
    for (const name of ["importSetSettings", "importSetRedirects", "importUpdateUser"]) expect(off.stepsOf(name), name).toEqual(bare.stepsOf(name));
    expect(off.stepsOf("importUpdateUser")).toContain("events.emit:user.updated");
    expect(off.triggers).toEqual(bare.triggers);
  });
});
