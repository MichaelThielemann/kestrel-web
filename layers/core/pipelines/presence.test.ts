import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkPreset, collectionVerbs, presetModuleConfig } from "./index";
import { presenceCollections } from "./features/presence";
import type { Feature, PresetOptions } from "./index";

const PRESENCE = "@michaelthielemann/kestrel-presence-memory";

const baseModules = [
  { use: "@michaelthielemann/kestrel-authn-multi" },
  { use: "@michaelthielemann/kestrel-authz-roles" },
  { use: "@michaelthielemann/kestrel-content-default" },
  { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: { "pages.body": "x" } } },
  { use: "@michaelthielemann/kestrel-media-default" },
  { use: "@michaelthielemann/kestrel-events-inmemory" },
  { use: "@michaelthielemann/kestrel-ratelimit-memory" },
  { use: "@michaelthielemann/kestrel-events-direct" },
];

const collections = {
  pages: { kind: "multi", fields: { slug: {}, title: {}, body: {}, status: {} } },
  news: { kind: "multi", fields: { title: {} } },
  footer: { kind: "single", fields: { text: {} } },
  settings: { kind: "single", fields: { navigation: {} } },
} as const;

function compose(features: readonly Feature[], modules: PresetOptions["modules"] = [...baseModules, { use: PRESENCE }]) {
  return checkPreset({ modules, features, collections, unlimitedLogin: true });
}

function stepsOf(result: ReturnType<typeof compose>, name: string): unknown {
  return result.preset.pipelines.find((pipeline) => pipeline.name === name)?.steps;
}

function httpTriggers(result: ReturnType<typeof compose>): string[] {
  return result.preset.triggers.flatMap((trigger) => ("http" in trigger && trigger.pipeline.includes("Presence") ? [`${trigger.http} ${trigger.pipeline}`] : []));
}

describe("the presence feature", () => {
  it("composes a touch and a leave pipeline per collection with an editor behind sign-in, the role and the write permission", () => {
    const result = compose(["presence"]);
    expect(result.problems).toEqual([]);
    expect(stepsOf(result, "touchPagePresence")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:pages.write", "presence.touch:pages"]);
    expect(stepsOf(result, "leavePagePresence")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:pages.write", "presence.leave:pages"]);
    expect(stepsOf(result, "touchNewsPresence")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:news.write", "presence.touch:news"]);
    expect(stepsOf(result, "leaveNewsPresence")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:news.write", "presence.leave:news"]);
    expect(stepsOf(result, "touchFooterPresence")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:footer.write", "presence.touch:footer"]);
    expect(stepsOf(result, "leaveSettingsPresence")).toEqual(["authn.requireUser", "authz.requireRole", "authz.require:settings.write", "presence.leave:settings"]);
  });

  it("routes the records of a multi collection by their id and a single collection by its name", () => {
    expect(httpTriggers(compose(["presence"]))).toEqual([
      "POST /pages/:id/presence touchPagePresence",
      "DELETE /pages/:id/presence leavePagePresence",
      "POST /news/:id/presence touchNewsPresence",
      "DELETE /news/:id/presence leaveNewsPresence",
      "POST /footer/presence touchFooterPresence",
      "DELETE /footer/presence leaveFooterPresence",
      "POST /settings/presence touchSettingsPresence",
      "DELETE /settings/presence leaveSettingsPresence",
    ]);
  });

  it("covers the redirects only while their feature is on", () => {
    const models = { ...collections, redirects: { kind: "single", fields: { rules: {} } } } as const;
    expect(presenceCollections(models)).toEqual(["pages", "news", "footer", "settings"]);
    expect(presenceCollections({ pages: collections.pages })).toEqual(["pages", "settings"]);
    expect(presenceCollections(models, true)).toEqual(["pages", "news", "footer", "settings", "redirects"]);
  });

  it("ends every presence of the caller in the sign-out pipeline before the session ends", () => {
    expect(stepsOf(compose(["presence"]), "logout")).toEqual(["authn.requireUser", "presence.leaveAll", "authn.logout", "events.emit:auth.loggedOut", "events.relay"]);
  });

  it("composes nothing for presence and leaves sign-out alone when the feature is not listed", () => {
    const result = compose([], baseModules);
    expect(result.problems).toEqual([]);
    expect(httpTriggers(result)).toEqual([]);
    expect(result.preset.pipelines.filter((pipeline) => pipeline.name.includes("Presence"))).toEqual([]);
    expect(stepsOf(result, "logout")).toEqual(["authn.requireUser", "authn.logout", "events.emit:auth.loggedOut", "events.relay"]);
  });

  it("warns about the module configured without the feature", () => {
    expect(compose([]).warnings.map((warning) => warning.code)).toContain("preset/module-without-feature");
  });

  it("refuses the feature without its module", () => {
    expect(compose(["presence"], baseModules).problems).toEqual([
      { code: "preset/feature-requires-module", message: `preset: feature "presence" requires module "${PRESENCE}"` },
    ]);
  });

  it("names the presence pipelines among a collection's verbs, so the admin finds them only where they are routed", () => {
    expect(collectionVerbs("pages", collections.pages)).toMatchObject({ presence: "touchPagePresence", leavePresence: "leavePagePresence" });
    expect(collectionVerbs("footer", collections.footer)).toMatchObject({ presence: "touchFooterPresence", leavePresence: "leaveFooterPresence" });
    expect(collectionVerbs("settings", collections.settings)).toMatchObject({ presence: "touchSettingsPresence", leavePresence: "leaveSettingsPresence" });
    expect(collectionVerbs("redirects", { kind: "single", fields: {} })).toMatchObject({ presence: "touchRedirectsPresence", leavePresence: "leaveRedirectsPresence" });
  });
});

describe("presetModuleConfig with the presence feature", () => {
  function modulesFor(features: readonly Feature[]): string[] {
    return presetModuleConfig({
      dataDir: "/srv/kestrel/data",
      blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve("/srv/kestrel/data", "blobs") } },
      model: { types: { pages: { kind: "multi", fields: { slug: { type: "text" }, title: { type: "text" }, body: { type: "json" }, status: { type: "text" } } } } },
      features,
      roles: { roles: { admin: ["*"] }, anonymous: [] },
      bootstrap: { username: "admin", passwordHash: "scrypt$00$00" },
    }).map((entry) => entry.use);
  }

  it("adds the presence module only when the feature is listed", () => {
    expect(modulesFor(["presence"])).toContain(PRESENCE);
    expect(modulesFor([])).not.toContain(PRESENCE);
  });
});
