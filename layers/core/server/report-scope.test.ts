import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { err, isOk, ok } from "@michaelthielemann/kestrel";
import { AUTHZ, type Authz } from "@michaelthielemann/kestrel-contracts/authz";
import { PERSISTENCE } from "@michaelthielemann/kestrel-contracts/persistence2";
import { contentTypes } from "../../../playground/shared/model";
import { collectionsOfRun, identityOfRun, reportScopeOf, reportVerbsOf } from "./utils/report-scope";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from "./__fixtures__/boot-preset";

const PASSWORD = "correct horse battery";
const LINKS = "@michaelthielemann/kestrel-links-default";
const REFERENCES = "@michaelthielemann/kestrel-references-default";
const COLLECTIONS = Object.keys(contentTypes);

function fromTypes(result: unknown): string[] {
  if (!Array.isArray(result)) throw new Error(`expected a list of rows, got ${JSON.stringify(result)}`);
  const types = result.map((row: unknown): unknown => (typeof row === "object" && row !== null ? Reflect.get(row, "fromType") : undefined));
  return types.filter((type): type is string => typeof type === "string").sort();
}

describe("which reports drop rows for the caller", () => {
  let appRoot: string;
  let preset: BootedPreset | undefined;

  beforeEach(() => {
    appRoot = mkdtempSync(join(tmpdir(), "kestrel-web-report-scope-"));
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url));
  });

  afterEach(async () => {
    await preset?.kestrel.stop();
    preset = undefined;
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it("flags both reports for a role without manage on a single collection, and the references report hides that collection's row", async () => {
    preset = await bootPlaygroundPreset(appRoot, {
      roles: { admin: ["*"], reporter: ["pages.manage", "blog.manage", "redirects.manage"], everything: COLLECTIONS.map((name) => `${name}.manage`) },
      anonymous: ["pages.read", "blog.read", "settings.read", "media.read"],
    });
    const { call, kestrel } = preset;
    const admin = await preset.login("admin", ADMIN_PASSWORD);
    for (const [username, role] of [["reporter-one", "reporter"], ["everything-one", "everything"]] as const) {
      expect((await call("createUser", "POST /users", { headers: admin, body: { username, password: PASSWORD, roles: [role] } })).status).toBe(200);
    }
    const reporter = await preset.login("reporter-one", PASSWORD);
    const everything = await preset.login("everything-one", PASSWORD);
    const persistence = kestrel.contracts.find(PERSISTENCE);
    const authz = kestrel.contracts.find(AUTHZ);
    if (persistence === undefined || authz === undefined) throw new Error("expected persistence@2 and authz@1 in the booted instance");
    for (const fromType of ["pages", "settings"]) {
      const row = { fromType, fromId: `${fromType}-1`, field: fromType === "settings" ? "navigation" : "body", locale: "", toTarget: "pages", toId: "missing", via: "ref", broken: true, checkedAt: 1 };
      expect(isOk(await persistence.createOne("references_index", row))).toBe(true);
    }

    const verbs = reportVerbsOf([{ use: LINKS, config: { reportVerb: "manage" } }, { use: REFERENCES, config: { reportVerb: "manage" } }]);
    const scope = async (headers: Record<string, string>) => reportScopeOf({ verbs, collections: COLLECTIONS, identity: identityOfRun(await call("me", "GET /me", { headers })), authz });

    expect(await scope(reporter)).toEqual({ links: true, references: true });
    expect(await scope(everything)).toBeUndefined();
    expect(await scope(admin)).toBeUndefined();
    expect(fromTypes((await call("brokenReferences", "GET /admin/references/broken", { headers: reporter })).result)).toEqual(["pages"]);
    expect(fromTypes((await call("brokenReferences", "GET /admin/references/broken", { headers: everything })).result)).toEqual(["pages", "settings"]);
  }, 60_000);
});

describe("reportScopeOf with a stand-in authz", () => {
  const identity = { id: "u1", claims: {} };
  const holding = (...held: string[]): Authz => ({ can: (_identity, permission) => Promise.resolve(ok(held.includes(permission))) });

  it("asks about each report's own verb", async () => {
    const verbs = reportVerbsOf([{ use: LINKS, config: { reportVerb: "read" } }, { use: REFERENCES, config: { reportVerb: "manage" } }]);
    expect(verbs).toEqual({ links: "read", references: "manage" });
    const authz = holding("pages.read", "blog.read", "settings.read", "redirects.read");
    expect(await reportScopeOf({ verbs, collections: COLLECTIONS, identity, authz })).toEqual({ references: true });
  });

  it("names no report for a module without reportVerb", async () => {
    expect(reportVerbsOf([{ use: LINKS }, { use: REFERENCES, config: {} }])).toEqual({});
    expect(await reportScopeOf({ verbs: {}, collections: COLLECTIONS, identity: undefined, authz: undefined })).toBeUndefined();
  });

  it("counts a report with a verb as scoped when the caller or the authz is missing", async () => {
    const verbs = { links: "manage", references: "manage" };
    expect(await reportScopeOf({ verbs, collections: COLLECTIONS, identity: undefined, authz: holding() })).toEqual({ links: true, references: true });
    expect(await reportScopeOf({ verbs, collections: COLLECTIONS, identity, authz: undefined })).toEqual({ links: true, references: true });
    expect(await reportScopeOf({ verbs: { links: "manage" }, collections: COLLECTIONS, identity: identityOfRun({ status: 401 }), authz: holding() })).toEqual({ links: true });
  });

  it("counts a report as scoped when authz answers with an error", async () => {
    const failing: Authz = { can: () => Promise.resolve(err({ code: "TRANSIENT", message: "down", retryable: true })) };
    expect(await reportScopeOf({ verbs: { references: "manage" }, collections: COLLECTIONS, identity, authz: failing })).toEqual({ references: true });
  });

  it("lists the model's types besides the schema's collections", () => {
    expect(collectionsOfRun({ types: { pages: {}, media: {} } }, ["pages", "blog"])).toEqual(["pages", "media", "blog"]);
    expect(collectionsOfRun(undefined, ["pages"])).toEqual(["pages"]);
  });

  it("reads an identity from the answer of the me pipeline", () => {
    expect(identityOfRun({ status: 200, result: { id: "u1", claims: { username: "a" } } })).toEqual({ id: "u1", claims: { username: "a" } });
    expect(identityOfRun({ status: 401 })).toBeUndefined();
  });
});
