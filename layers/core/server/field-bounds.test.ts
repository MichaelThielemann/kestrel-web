import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, toNodeListener } from "h3";
import { boot, silentLogger, type Kestrel } from "@michaelthielemann/kestrel";
import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";
import { createKestrelHandler } from "@michaelthielemann/kestrel-h3";
import insights from "@michaelthielemann/kestrel-insights";
import { presetModules } from "#kestrel/modules";
import { definePreset, presetModuleConfig } from "#kestrel/pipelines";
import { blockSchema } from "../block-schema";
import type { SerializedBlock, SerializedField } from "../app/types/kestrel";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, ...extra });

const blocks: SerializedBlock[] = [
  {
    name: "gallery",
    fields: {
      images: field("media", { options: { multiple: true, max: 2 } }),
      caption: field("text", { options: { maxLength: 6 } }),
      poster: field("media", { options: { accept: "image" } }),
      rows: field("repeater", { options: { max: 1, fields: { label: field("text", { options: { maxLength: 3 } }) } } }),
    },
  },
];

function objectField(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;
}

describe("the preset serves the bounds and media types the fields declare to the server", () => {
  let appRoot = "";
  let kestrel: Kestrel | undefined;
  let server: Server | undefined;
  let base = "";
  let token = "";

  async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) };
    const response = await fetch(`${base}/api${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    return { status: response.status, json: text === "" ? undefined : JSON.parse(text) };
  }

  async function upload(name: string, type: string, bytes: Uint8Array): Promise<string> {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type }), name);
    const response = await fetch(`${base}/api/media`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
    const json: unknown = await response.json();
    expect(response.status, JSON.stringify(json)).toBe(200);
    return String(objectField(json, "id"));
  }

  let counter = 0;
  function create(extra: Record<string, unknown>): Promise<{ status: number; json: unknown }> {
    counter += 1;
    return call("POST", "/pages", { locale: "de", slug: `page-${counter}`, title: `Page ${counter}`, status: "draft", body: [], ...extra });
  }

  function refusal(result: { json: unknown }): string {
    return String(objectField(result.json, "error"));
  }

  beforeAll(async () => {
    appRoot = mkdtempSync(join(tmpdir(), "kestrel-web-field-bounds-"));
    const schemaFile = join(appRoot, "pages.body.json");
    writeFileSync(schemaFile, JSON.stringify(blockSchema(blocks)));
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_DATA_DIR = join(appRoot, "data");
    process.env.KESTREL_BLOCK_SCHEMA = schemaFile;
    const { contentModel, features, homeSlug, prefixPrimary } = await import("../../../playground/shared/model");
    const { default: playgroundUi } = await import("../../../playground/shared/collections-ui");
    const { default: fieldTypes } = await import("../../../playground/shared/field-types");
    const pages = contentModel.types.pages;
    const types = { ...contentModel.types, pages: { ...pages, fields: { ...pages.fields, score: { type: "number" as const }, tags: { type: "json" as const }, gallery: { type: "json" as const } } } };
    const ui = playgroundUi.pages;
    const collectionsUi = {
      ...playgroundUi,
      pages: { ...ui, fieldOverrides: { ...ui?.fieldOverrides, title: { options: { maxLength: 8 } }, score: { options: { min: 1, max: 10 } }, tags: { type: "repeater", options: { max: 2, fields: {} } }, gallery: { type: "media", options: { multiple: true, accept: "image" } } } },
    };
    const model = { ...contentModel, types };
    const dataDir = resolve(appRoot, "data");
    const modules = presetModuleConfig({
      dataDir,
      blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(dataDir, "blobs") } },
      model,
      features,
      replication: { siteId: "test-site" },
      collectionsUi,
      homeSlug,
      prefixPrimary,
      fieldTypes,
      roles: { roles: { admin: ["*"] }, anonymous: ["pages.read", "blog.read", "settings.read", "media.read"] },
      bootstrap: {
        username: "admin",
        passwordHash: "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98",
      },
    });
    const preset = definePreset({ modules, features, collections: types, collectionsUi, fieldTypes });
    const config = defineConfig({ modules, triggers: preset.triggers, http: null });
    kestrel = await boot({ config, modules: presetModules(config.modules, { "@michaelthielemann/kestrel-insights": insights }), pipelines: preset.pipelines, logger: silentLogger });
    await kestrel.start();
    const app = createApp();
    app.use(createKestrelHandler(kestrel, { mountPath: "/api" }));
    server = createServer(toNodeListener(app));
    await new Promise<void>((resolveListening) => server?.listen(0, "127.0.0.1", resolveListening));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
    const login = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "admin", password: "change-me" }) });
    token = String(objectField(await login.json(), "token"));
  }, 60_000);

  afterAll(async () => {
    await new Promise<void>((resolveClosed) => {
      server?.closeAllConnections();
      server?.close(() => resolveClosed());
    });
    await kestrel?.stop();
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_DATA_DIR;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it("saves a page within its bounds", async () => {
    const saved = await create({ title: "Short", score: 5, tags: [{}, {}] });
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);
  });

  it("refuses a title above maxLength and names the field", async () => {
    const refused = await create({ title: "A title past the limit" });
    expect(refused.status).toBe(400);
    expect(refusal(refused)).toContain("pages.title");
  });

  it("refuses a number outside its range and names the field", async () => {
    for (const score of [0, 11]) {
      const refused = await create({ score });
      expect(refused.status, String(score)).toBe(400);
      expect(refusal(refused)).toContain("pages.score");
    }
  });

  it("refuses a list above max and names the field", async () => {
    const refused = await create({ tags: [{}, {}, {}] });
    expect(refused.status).toBe(400);
    expect(refusal(refused)).toContain("pages.tags");
  });

  it("refuses a block above its bounds and a file of another type in a field that accepts images, and names the field", async () => {
    const file = await upload("notes.pdf", "application/pdf", new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]));
    const props = (extra: Record<string, unknown>) => [{ type: "gallery", props: extra }];
    const tooMany = await create({ body: props({ images: [file, file, file] }) });
    expect(tooMany.status).toBe(400);
    expect(refusal(tooMany)).toContain("pages.body");
    expect(refusal(tooMany)).toContain("items");
    const tooLong = await create({ body: props({ caption: "far too long" }) });
    expect(tooLong.status).toBe(400);
    expect(refusal(tooLong)).toContain("characters");
    const rows = await create({ body: props({ rows: [{}, {}] }) });
    expect(rows.status).toBe(400);
    const wrongType = await create({ body: props({ poster: file }) });
    expect(wrongType.status).toBe(400);
    expect(objectField(wrongType.json, "code")).toBe("MEDIA_TYPE_NOT_ACCEPTED");
    expect(refusal(wrongType)).toContain("poster");
  });

  it("refuses a file of another type in a collection list of images and names the field", async () => {
    const pdf = await upload("list.pdf", "application/pdf", new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]));
    const image = await upload("list.png", "image/png", PNG);
    const refused = await create({ gallery: [image, pdf] });
    expect(refused.status).toBe(400);
    expect(objectField(refused.json, "code")).toBe("MEDIA_TYPE_NOT_ACCEPTED");
    expect(refusal(refused)).toContain("gallery");
    expect((await create({ gallery: [image] })).status).toBe(200);
  });

  it("refuses a file of another type in a collection image field and takes an image", async () => {
    const pdf = await upload("plan.pdf", "application/pdf", new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]));
    const image = await upload("dot.png", "image/png", PNG);
    const refused = await create({ shareImage: pdf });
    expect(refused.status).toBe(400);
    expect(objectField(refused.json, "code")).toBe("MEDIA_TYPE_NOT_ACCEPTED");
    expect(refusal(refused)).toContain("shareImage");
    const saved = await create({ shareImage: image, body: [{ type: "gallery", props: { poster: image, images: [image, image] } }] });
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);
  });
});
