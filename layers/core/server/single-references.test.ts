import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { silentLogger } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { tempDir } from "../../../test-setup/temp-dir.ts";
import { blockSchema } from "../block-schema";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from "./__fixtures__/boot-preset";
import { versionIn } from "./__fixtures__/versioned";

type Json = Record<string, unknown>;

const MISSING = "0b9f6f0e-6d0b-4f0e-9a51-0d5f3c1c2a11";

describe("a reference in a single collection", () => {
  let appRoot = "";
  let site: BootedPreset;
  let headers: Record<string, string> = {};
  let page = "";

  const read = (pipeline: string, path: string) => site.call(pipeline, `GET ${path}`, { headers, query: { locale: "de" } });
  const setFooter = async (body: Json) => site.call("setFooter", "PUT /footer", { headers, query: { locale: "de", expectedUpdatedAt: versionIn(await read("getFooter", "/footer")) }, body });

  beforeAll(async () => {
    appRoot = tempDir("kestrel-web-single-references-");
    const schemaFile = join(appRoot, "pages.body.json");
    writeFileSync(schemaFile, JSON.stringify(blockSchema([{ name: "note", fields: { text: { type: "text", required: false, unique: false } } }])));
    vi.stubEnv("KESTREL_APP_ROOT", appRoot);
    vi.stubEnv("KESTREL_BLOCK_SCHEMA", schemaFile);
    const collections = { footer: { kind: "single" as const, fields: { title: { type: "text" as const }, imprint: { type: "ref" as const, to: "pages" } } } };
    site = await bootPlaygroundPreset(appRoot, { roles: { admin: ["*"] }, anonymous: ["media.read"] }, { collections, features: ["eventsQueue", "transfer"], logger: silentLogger });
    headers = await site.login("admin", ADMIN_PASSWORD);
    const created = await site.call("createPage", "POST /pages", { headers, body: { locale: "de", slug: "impressum", title: "Impressum", status: "draft", body: [] } });
    page = boundaryCast<{ id: string }>(created.result, "host").id;
  }, 60_000);
  afterAll(async () => {
    await site.kestrel.stop();
    vi.unstubAllEnvs();
    rmSync(appRoot, { recursive: true, force: true });
  });

  it.each([["is no id", "no id"], ["is the id of no document", MISSING]])("refuses a value that %s, naming the field, and stores nothing", async (_case, value) => {
    const refused = await setFooter({ title: "Fuß", imprint: value });
    expect(refused).toMatchObject({ status: 400, code: "DANGLING_REF", details: { fields: [{ field: "imprint" }] } });
    expect((await read("getFooter", "/footer")).result).not.toMatchObject({ title: "Fuß" });
  });

  it("takes the id of a document and an empty field", async () => {
    for (const imprint of [page, null]) {
      const set = await setFooter({ title: "Fuß", imprint });
      expect(set.status, set.error).toBe(200);
      expect((await read("getFooter", "/footer")).result).toMatchObject({ title: "Fuß", imprint });
    }
  });

  it("checks them in the import of a transfer file too", () => {
    const steps = site.kestrel.describe().pipelines.find((pipeline) => pipeline.name === "importSetFooter")?.steps ?? [];
    expect(JSON.stringify(steps)).toContain('"references.check:footer"');
  });

  it("starts without a warning about a save that does not check its references", () => {
    expect(site.kestrel.warnings.filter((warning) => "check" in warning && warning.check === "write-without-reference-check")).toEqual([]);
  });
});
