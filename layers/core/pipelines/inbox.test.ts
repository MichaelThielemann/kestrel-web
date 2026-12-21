import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { describe, expect, it } from "vitest";
import { contentTypes } from "../../../playground/shared/model";
import fieldTypes from "../../../playground/shared/field-types";
import { checkPreset, definePreset, inboxTypes, presetModuleConfig } from "./index";
import type { Feature, ModuleEntry } from "./index";

const INBOX = "@michaelthielemann/kestrel-inbox-default";
const CORE: Feature[] = ["references", "images", "eventsQueue", "audit"];

function modulesFor(features: readonly Feature[], inbox?: { retentionDays?: number; maxPerUser?: number }): ModuleEntry[] {
  return presetModuleConfig({
    dataDir: "/tmp/kestrel-inbox-config",
    blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: "/tmp/kestrel-inbox-config/blobs" } },
    model: { locales: ["de", "en"], defaultLocale: "de", types: contentTypes },
    features,
    fieldTypes,
    roles: { roles: { admin: ["*"], editor: ["pages.*"] }, anonymous: ["pages.read", "blog.read", "media.read"] },
    bootstrap: { username: "admin", passwordHash: "x" },
    ...(inbox === undefined ? {} : { inbox }),
  });
}

function compose(features: readonly Feature[], audit?: { recordChanges?: boolean; recordTransferFailures?: boolean }) {
  return definePreset({ modules: modulesFor(features), features, collections: contentTypes, fieldTypes, unlimitedLogin: true, ...(audit === undefined ? {} : { audit }) });
}

function stepsOf(preset: ReturnType<typeof compose>, name: string): unknown {
  return preset.pipelines.find((pipeline) => pipeline.name === name)?.steps;
}

function configOf(entry: ModuleEntry | undefined): Record<string, unknown> {
  const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry);
  return typeof config === "object" && config !== null ? Object.fromEntries(Object.entries(config)) : {};
}

function typesOf(modules: readonly ModuleEntry[]): unknown {
  const entry = modules.find((candidate) => candidate.use === INBOX);
  return configOf(entry).types;
}

describe("the inbox feature", () => {
  it("composes the four own-message routes behind sign-in and the role, without a permission", () => {
    const preset = compose([...CORE, "inbox"]);
    expect(stepsOf(preset, "inboxMessages")).toEqual(["authn.requireUser", "authz.requireRole", "inbox.list"]);
    expect(stepsOf(preset, "inboxUnread")).toEqual(["authn.requireUser", "authz.requireRole", "inbox.unread"]);
    expect(stepsOf(preset, "markInboxRead")).toEqual(["authn.requireUser", "authz.requireRole", "inbox.markRead"]);
    expect(stepsOf(preset, "removeInboxMessages")).toEqual(["authn.requireUser", "authz.requireRole", "inbox.remove"]);
    expect(preset.triggers).toEqual(expect.arrayContaining([
      { http: "GET /admin/inbox", pipeline: "inboxMessages" },
      { http: "GET /admin/inbox/unread", pipeline: "inboxUnread" },
      { http: "POST /admin/inbox/read", pipeline: "markInboxRead" },
      { http: "POST /admin/inbox/remove", pipeline: "removeInboxMessages" },
    ]));
  });

  it("removes a deleted account's messages and prunes expired ones every day", () => {
    const preset = compose([...CORE, "inbox"]);
    expect(stepsOf(preset, "removeUserInbox")).toEqual(["inbox.removeUser"]);
    expect(stepsOf(preset, "pruneInbox")).toEqual(["inbox.prune"]);
    expect(preset.triggers).toEqual(expect.arrayContaining([{ event: "user.deleted", pipeline: "removeUserInbox" }, { cron: "20 3 * * *", pipeline: "pruneInbox" }]));
  });

  it("makes a message only for a change by another person to the account, never for the actor", () => {
    const preset = compose([...CORE, "inbox"]);
    expect(stepsOf(preset, "inboxPasswordSet")).toEqual(["inbox.deliver:account.passwordSet?to=id&unlessActor=true"]);
    expect(stepsOf(preset, "inboxAccountUpdated")).toEqual(["inbox.deliver:account.updated?to=id&unlessActor=true"]);
    const events = preset.triggers.flatMap((trigger) => ("event" in trigger && trigger.pipeline.startsWith("inbox") ? [trigger.event] : []));
    expect(events).toEqual(["user.passwordSet", "user.updated"]);
    expect(events).not.toContain("user.passwordChanged");
  });

  it("adds the second-factor message with mfa and the job messages with transfer, each for the person who started the job", () => {
    const features: Feature[] = [...CORE, "mfa", "transfer", "inbox"];
    const preset = compose(features);
    expect(stepsOf(preset, "inboxSecondFactorReset")).toEqual(["inbox.deliver:account.secondFactorReset?to=id&unlessActor=true"]);
    expect(stepsOf(preset, "inboxTransferFinished")).toEqual(["inbox.deliver:transfer.finished?to=userId&params=kind,jobId,failed"]);
    expect(stepsOf(preset, "inboxTransferFailed")).toEqual(["inbox.deliver:transfer.failed?to=userId&params=kind,jobId"]);
    expect(preset.triggers).toEqual(expect.arrayContaining([
      { event: "user.secondFactorReset", pipeline: "inboxSecondFactorReset" },
      { event: "transfer.finished", pipeline: "inboxTransferFinished" },
      { event: "transfer.failed", pipeline: "inboxTransferFailed" },
    ]));
  });

  it("leaves a failed transfer out of the audit log unless audit.recordTransferFailures is on", () => {
    const off = compose([...CORE, "transfer", "inbox"]);
    expect(off.triggers).toContainEqual({ event: "transfer.finished", pipeline: "auditFinishedTransfers" });
    expect(off.triggers).not.toContainEqual({ event: "transfer.failed", pipeline: "auditFinishedTransfers" });
    expect(off.triggers).toContainEqual({ event: "transfer.failed", pipeline: "inboxTransferFailed" });
    expect(compose([...CORE, "transfer"], { recordChanges: true }).triggers).not.toContainEqual({ event: "transfer.failed", pipeline: "auditFinishedTransfers" });
    expect(compose([...CORE, "transfer"], { recordTransferFailures: true }).triggers).toContainEqual({ event: "transfer.failed", pipeline: "auditFinishedTransfers" });
  });

  it("composes nothing without the feature", () => {
    const preset = compose([...CORE, "mfa", "transfer"]);
    expect(preset.pipelines.filter((pipeline) => /inbox/i.test(pipeline.name))).toEqual([]);
    expect(modulesFor([...CORE, "mfa", "transfer"]).some((entry) => entry.use === INBOX)).toBe(false);
  });

  it("refuses the feature without its module and warns about the module without the feature", () => {
    const features: Feature[] = [...CORE, "inbox"];
    const without = modulesFor(CORE);
    expect(checkPreset({ modules: without, features, collections: contentTypes, fieldTypes, unlimitedLogin: true }).problems.map((problem) => problem.code)).toContain("preset/feature-requires-module");
    expect(checkPreset({ modules: modulesFor(features), features: CORE, collections: contentTypes, fieldTypes, unlimitedLogin: true }).warnings.map((warning) => warning.code)).toContain("preset/module-without-feature");
  });

  it("lists the allowed message types after the rows the composed pipelines deliver", () => {
    expect(typesOf(modulesFor([...CORE, "inbox"]))).toEqual(["account.passwordSet", "account.updated"]);
    expect(typesOf(modulesFor([...CORE, "mfa", "transfer", "inbox"]))).toEqual(["account.passwordSet", "account.updated", "account.secondFactorReset", "transfer.finished", "transfer.failed"]);
  });

  it("passes retention and the per-user cap to the module and lets every signed-in account with a role run the routes", () => {
    const modules = modulesFor([...CORE, "inbox"], { retentionDays: 7, maxPerUser: 20 });
    const entry = modules.find((candidate) => candidate.use === INBOX);
    expect(entry === undefined ? undefined : effectiveModuleConfig(entry)).toMatchObject({ retentionDays: 7, maxPerUser: 20 });
    const authz = modules.find((candidate) => candidate.use === "@michaelthielemann/kestrel-authz-roles");
    const open = configOf(authz).permissionlessPipelines;
    for (const name of ["inboxMessages", "inboxUnread", "markInboxRead", "removeInboxMessages"]) expect(open).toContain(name);
  });
  it("names the types a hand-written inbox entry lacks, and accepts the list inboxTypes() builds", () => {
    const features = [...CORE, "inbox"] as const;
    const modules = modulesFor(features);
    const options = (types: string[]) => ({
      modules: modules.map((entry) => (entry.use === INBOX ? { use: INBOX, config: { types } } : entry)),
      features,
      collections: contentTypes,
      fieldTypes,
      unlimitedLogin: true,
    });
    const problem = checkPreset(options(["account.updated"])).problems.find((found) => found.code === "preset/inbox-needs-types");
    expect(problem?.message).toContain('"account.passwordSet"');
    expect(problem?.message).toContain("inboxTypes(modules)");
    expect(checkPreset(options(inboxTypes(modules))).problems.map((found) => found.code)).not.toContain("preset/inbox-needs-types");
  });

  it("lists the types of the sources the modules wire, and none for an empty list", () => {
    expect(inboxTypes([])).toEqual(["account.passwordSet", "account.updated"]);
    expect(inboxTypes([{ use: "@michaelthielemann/kestrel-transfer-default" }])).toEqual(expect.arrayContaining(["transfer.finished", "transfer.failed"]));
  });
});
