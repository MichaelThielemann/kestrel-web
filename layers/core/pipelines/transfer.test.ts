import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { definePipeline } from "@michaelthielemann/kestrel/definePipeline";
import { describe, expect, it } from "vitest";
import { contentTypes } from "../../../playground/shared/model";
import fieldTypes from "../../../playground/shared/field-types";
import { checkPreset, presetModuleConfig, presetTransferConfig, transferQueueConfig, withTransferRights } from "./index";
import type { Feature, ModuleEntry } from "./index";
import { withTransferPipelines } from "./transfer";

const TRANSFER = "@michaelthielemann/kestrel-transfer-default";
const QUEUE = "@michaelthielemann/kestrel-events-queue";
const FEATURES: Feature[] = ["references", "redirects", "images", "eventsQueue", "transfer"];

function modulesFor(features: readonly Feature[], extra: { eventsQueue?: { maxAttempts: number }; roles?: Record<string, string[]> } = {}): ModuleEntry[] {
  return presetModuleConfig({
    dataDir: "/tmp/kestrel-transfer-config",
    blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: "/tmp/kestrel-transfer-config/blobs" } },
    model: { locales: ["de", "en"], defaultLocale: "de", types: contentTypes },
    features,
    fieldTypes,
    roles: { roles: extra.roles ?? { admin: ["*"], editor: ["pages.*"] }, anonymous: ["pages.read", "blog.read", "media.read"] },
    bootstrap: { username: "admin", passwordHash: "x" },
    ...(extra.eventsQueue === undefined ? {} : { eventsQueue: extra.eventsQueue }),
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
    expect(configOf(modules, TRANSFER)).toEqual(presetTransferConfig({ features: FEATURES, collections: contentTypes }));
    expect(configOf(modules, QUEUE).lanes).toMatchObject(transferQueueConfig(presetTransferConfig({ features: FEATURES, collections: contentTypes })).lanes);
    expect(configOf(modules, "@michaelthielemann/kestrel-references-default").richtextLinks).toBe(true);
    expect(configOf(modules, "@michaelthielemann/kestrel-authz-roles").roles).toEqual({ admin: ["pages.*", "users.*", "transfer.export", "transfer.import"], editor: ["pages.*"] });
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

  it("refuses a queue that gives up no later than the transfer module", () => {
    expect(codes(FEATURES, modulesFor(FEATURES, { eventsQueue: { maxAttempts: 3 } })).problems).toContain("preset/transfer-attempts");
    expect(codes(FEATURES, modulesFor(FEATURES, { eventsQueue: { maxAttempts: 4 } })).problems).not.toContain("preset/transfer-attempts");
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

  it("returns everything as given without a transfer module", () => {
    const wiring = { modules: [{ use: QUEUE, config: {} }], triggers: [], pipelines: save };
    expect(withTransferPipelines(wiring, definitions)).toBe(wiring);
  });

  it("derives from the final list, a project's own replacement included, and adds the event triggers", () => {
    const own = [definePipeline({ name: "createPage", steps: ["authn.requireUser", "authz.require:pages.write", "project.stamp", { atomic: ["content.create:pages"] }] }), save[1]!];
    const result = withTransferPipelines({ modules: [{ use: TRANSFER, config: { routes: routes.slice(0, 1), exports } }], triggers: [], pipelines: own }, definitions);
    expect(result.pipelines.find((pipeline) => pipeline.name === "importCreatePage")?.steps).toEqual(["transfer.loadEntry:importCreatePage", "authn.identifyActor", "authz.require:pages.write", "project.stamp", { atomic: ["content.createWithId:pages"] }]);
    expect(result.pipelines.find((pipeline) => pipeline.name === "checkCreatePage")?.steps).toEqual(["transfer.loadEntry:importCreatePage", "authn.identifyActor", "authz.require:pages.write", "content.planImport:pages", "transfer.recordCheck"]);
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
