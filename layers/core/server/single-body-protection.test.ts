import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isBinaryResult, silentLogger } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { contentTypes } from "../../../playground/shared/model";
import { blankPng } from "../../../e2e/support/png";
import { tempDir } from "../../../test-setup/temp-dir.ts";
import type { ContentModelType } from "#kestrel/pipelines";
import type { SerializedBlock, SerializedField } from "../app/types/kestrel";
import { blockSchema } from "../block-schema";
import type { CollectionUi } from "../collections-ui";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from "./__fixtures__/boot-preset";

type Values = Record<string, unknown>;

interface Answer {
  status: number;
  code: string | undefined;
  error: string | undefined;
  details: unknown;
  result: Values;
}

interface Single {
  name: string;
  set: string;
  get: string;
  required: Values;
}

const CABINET: Single = { name: "cabinet", set: "setCabinet", get: "getCabinet", required: { name: "Tide tables" } };
const ATRIUM: Single = { name: "atrium", set: "setAtrium", get: "getAnyAtrium", required: { name: "Tide tables", status: "draft" } };
const SETTINGS: Single = { name: "settings", set: "setSettings", get: "getSettings", required: { title: "Tide tables", mounts: { blog: null } } };
const SINGLES = [CABINET, ATRIUM, SETTINGS];

const DIRTY = '<p>High <em>tide</em></p><img src="buoy.png" onerror="alert(1)"><script>alert(1)</script>';
const CLEAN = '<p>High <em>tide</em></p><img src="buoy.png" />';
const UNSAFE = { type: "external", url: "javascript:alert(1)" };
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]);

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, ...extra });
const cells = { text: field("richtext"), target: field("link"), cover: field("media", { options: { accept: "image" } }), office: field("relation", { relation: { collection: "offices", many: false } }) };
const PANEL: SerializedBlock = { name: "panel", fields: { heading: field("text", { required: true }), level: field("number", { options: { max: 6 } }), ...cells, rows: field("repeater", { options: { fields: cells } }) }, slots: ["main"] };

const offices: ContentModelType<string> = { kind: "multi", fields: { name: { type: "text", required: true } } };
const cabinet: ContentModelType<string> = { kind: "single", fields: { name: { type: "text", required: true }, body: { type: "json" } } };
const atrium: ContentModelType<string> = { kind: "single", fields: { name: { type: "text", required: true, localized: true }, status: { type: "enum", options: ["draft", "published"], required: true }, body: { type: "json", localized: true } } };
const settings: ContentModelType<string> = { ...contentTypes.settings, fields: { ...contentTypes.settings.fields, body: { type: "json" } } };

const uiWith = (editor: "blocks" | "fields"): Record<string, CollectionUi> => ({
  offices: { label: { singular: "Office", plural: "Offices" } },
  ...Object.fromEntries(SINGLES.map(({ name }) => [name, { label: { singular: name }, editor }])),
});

const ROLES = { roles: { admin: ["*"] }, anonymous: ["media.read"] };

let count = 0;
const panel = (props: Values, slots?: Values): Values => ({ id: `b${(count += 1)}`, type: "panel", props: { heading: "Tides", ...props }, ...(slots === undefined ? {} : { slots }) });

const PLACES: [string, (props: Values) => unknown][] = [
  ["a block", (props) => [panel(props)]],
  ["a row of a block", (props) => [panel({ rows: [props] })]],
  ["a block in a slot", (props) => [panel({}, { main: [panel(props)] })]],
];

describe("the body of a single collection with the block editor", () => {
  let appRoot: string;
  let preset: BootedPreset | undefined;
  let headers: Record<string, string> = {};

  const start = async (options: BootOptions = {}): Promise<void> => {
    await preset?.kestrel.stop();
    preset = undefined;
    preset = await bootPlaygroundPreset(appRoot, ROLES, { collections: { offices, cabinet, atrium, settings }, collectionsUi: uiWith("blocks"), logger: silentLogger, ...options });
    headers = await preset.login("admin", ADMIN_PASSWORD);
  };
  const running = (): BootedPreset => {
    if (preset === undefined) throw new Error("expected a booted server");
    return preset;
  };

  const run = async (pipeline: string, input: { params?: Record<string, string>; query?: Values; body?: Values } = {}): Promise<Answer> => {
    const answer = await running().call(pipeline, pipeline, { headers, ...input, query: { locale: "de", ...input.query } });
    return { status: answer.status, code: answer.code, error: answer.error, details: answer.details, result: boundaryCast<Values>(answer.result ?? {}, "host") };
  };
  const answered = async (answer: Promise<Answer>): Promise<Values> => {
    const { status, error, result } = await answer;
    expect(status, error).toBe(200);
    return result;
  };

  const upload = async (filename: string, contentType: string, data: Uint8Array): Promise<string> => {
    const { status, error, result } = await running().kestrel.run("uploadMedia", { trigger: { kind: "http", name: "POST /media" }, headers, files: [{ field: "file", filename, contentType, data }] });
    expect(status, error).toBe(200);
    return boundaryCast<{ id: string }>(result, "host").id;
  };
  const photo = () => upload("picture.png", "image/png", new Uint8Array(blankPng(4, 4)));
  const office = async (): Promise<string> => String((await answered(run("createOffices", { body: { locale: "de", name: "Harbour" } }))).id);

  const state = async ({ get }: Single, locale = "de"): Promise<Values> => (await run(get, { query: { locale } })).result;
  const set = async (single: Single, body: unknown, values: Values = {}, locale = "de"): Promise<Answer> =>
    run(single.set, { query: { locale, expectedUpdatedAt: String((await state(single)).updatedAt ?? 0) }, body: { locale, ...single.required, body, ...values } });

  beforeEach(() => {
    appRoot = tempDir("kestrel-web-single-body-");
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = resolve(appRoot, "pages.body.json");
    writeFileSync(process.env.KESTREL_BLOCK_SCHEMA, JSON.stringify(blockSchema([PANEL])));
  });

  afterEach(async () => {
    await preset?.kestrel.stop();
    preset = undefined;
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it.each(SINGLES)("is stored clean in $name, in a block, in a row and in a slot", async (single) => {
    await start();
    for (const [place, body] of PLACES) {
      const sent = body({ text: DIRTY });
      expect((await set(single, sent)).status, place).toBe(200);
      const stored = JSON.stringify((await state(single)).body);
      expect(stored, place).toBe(JSON.stringify(sent).replaceAll(JSON.stringify(DIRTY).slice(1, -1), JSON.stringify(CLEAN).slice(1, -1)));
    }
  }, 60_000);

  it.each(SINGLES)("is refused in $name with a script in a link, a block nobody declares, a bound that is broken and no list", async (single) => {
    await start();
    await answered(set(single, [panel({})]));
    const before = await state(single);
    const refused: [string, unknown][] = [
      ...PLACES.map(([place, body]): [string, unknown] => [`a link in ${place}`, body({ target: UNSAFE })]),
      ["an unknown block", [{ id: "x1", type: "ticker", props: { html: DIRTY } }]],
      ["an unknown prop", [panel({ html: DIRTY })]],
      ["a bound", [panel({ level: 7 })]],
      ["a text", DIRTY],
      ["an object", { first: panel({ text: DIRTY }) }],
    ];
    for (const [what, body] of refused) expect(await set(single, body), what).toMatchObject({ status: 400, code: "VALIDATION" });
    expect(await state(single)).toEqual(before);
  }, 60_000);

  it.each(SINGLES)("keeps the files and entries it uses in $name from being deleted, and takes no file of another type", async (single) => {
    await start();
    for (const [place, body] of PLACES) {
      const [cover, held] = [await photo(), await office()];
      await answered(set(single, body({ cover, office: held })));
      expect((await run("deleteMedia", { params: { id: cover } })).status, `the file in ${place}`).toBe(409);
      expect((await run("deleteOffices", { params: { id: held } })).status, `the entry in ${place}`).toBe(409);
      const paper = await upload("plan.pdf", "application/pdf", PDF);
      expect(await set(single, body({ cover: paper })), place).toMatchObject({ status: 400, code: "MEDIA_TYPE_NOT_ACCEPTED" });
      expect(JSON.stringify((await state(single)).body), place).toContain(cover);
    }
  }, 90_000);

  it("is checked in the language it is written in", async () => {
    await start();
    await answered(set(ATRIUM, [panel({ text: DIRTY })]));
    await answered(set(ATRIUM, [panel({ text: DIRTY })], { name: "Tides" }, "en"));
    for (const locale of ["de", "en"]) expect(JSON.stringify((await state(ATRIUM, locale)).body)).not.toContain("script");
    expect(await set(ATRIUM, [panel({ target: UNSAFE })], { name: "Tides" }, "en")).toMatchObject({ status: 400, code: "VALIDATION" });
  }, 60_000);

  it("may keep a gap in a draft and does not go live with one", async () => {
    await start();
    const gap = [panel({ heading: "" })];
    await answered(set(ATRIUM, gap));
    expect((await set(ATRIUM, gap, { status: "published" })).status).toBe(400);
    expect((await set(CABINET, gap)).status).toBe(400);
    expect((await state(ATRIUM)).status).toBe("draft");
  }, 60_000);

  it.each(SINGLES)("stays readable in $name as it was stored before, is protected from the start on and corrected by the next save", async (single) => {
    await start({ collectionsUi: uiWith("fields") });
    const [cover, held] = [await photo(), await office()];
    const stored = [panel({ text: DIRTY, target: UNSAFE, cover, office: held }), { id: "x1", type: "ticker", props: {} }];
    await answered(set(single, stored));

    await start();
    expect((await state(single)).body).toEqual(stored);
    expect((await run("deleteMedia", { params: { id: cover } })).status).toBe(409);
    expect((await run("deleteOffices", { params: { id: held } })).status).toBe(409);
    expect(await set(single, stored)).toMatchObject({ status: 400, code: "VALIDATION" });
    await answered(set(single, [panel({ text: DIRTY, cover, office: held })]));
    expect(JSON.stringify((await state(single)).body)).not.toContain("script");
  }, 90_000);

  it("is checked with the schema a project brings for it, and is left alone in a form without the block editor", async () => {
    mkdirSync(resolve(appRoot, "schemas"), { recursive: true });
    const own = { type: "array", items: { type: "object", properties: { id: { type: "string" }, type: { const: "note" }, props: { type: "object", properties: { text: { type: "string", format: "html" } }, additionalProperties: false } }, required: ["type"], additionalProperties: false } };
    writeFileSync(resolve(appRoot, "schemas/cabinet.body.json"), JSON.stringify(own));
    await start();
    expect(await set(CABINET, [panel({})])).toMatchObject({ status: 400, code: "VALIDATION" });
    await answered(set(CABINET, [{ id: "n1", type: "note", props: { text: DIRTY } }]));
    expect((await state(CABINET)).body).toEqual([{ id: "n1", type: "note", props: { text: CLEAN } }]);

    rmSync(resolve(appRoot, "schemas"), { recursive: true });
    await start({ collectionsUi: uiWith("fields") });
    await answered(set(CABINET, { free: ["form"] }));
    expect((await state(CABINET)).body).toEqual({ free: ["form"] });
  }, 90_000);

  describe("in an import", () => {
    const until = async (pipeline: string, id: string, phases: readonly string[]): Promise<Values> => {
      const deadline = Date.now() + 30_000;
      for (;;) {
        await running().kestrel.run("advanceTransfers", { trigger: { kind: "cron", name: "advanceTransfers" } });
        const current = await answered(run(pipeline, { params: { id } }));
        if (phases.includes(String(current.phase)) || Date.now() > deadline) return current;
        await new Promise((done) => setTimeout(done, 50));
      }
    };

    const exported = async (content: readonly string[]): Promise<Uint8Array> => {
      const id = String((await answered(run("startTransferExport", { body: { content } }))).id);
      expect((await until("readTransferExport", id, ["finished", "failed"])).phase).toBe("finished");
      const part = await running().kestrel.run("downloadTransferExport", { trigger: { kind: "http", name: "downloadTransferExport" }, headers, params: { id }, payload: { part: 0 }, query: { part: "0" } });
      if (!isBinaryResult(part.result)) throw new Error(`expected the export part, got ${part.status} ${part.error ?? ""}`);
      return part.result.data;
    };

    const imported = async (file: Uint8Array): Promise<void> => {
      const id = String((await answered(run("createTransferUpload", { body: { size: file.length, sha256: createHash("sha256").update(file).digest("hex") } }))).id);
      const sent = await running().kestrel.run("uploadTransferPart", { trigger: { kind: "http", name: "uploadTransferPart" }, headers, params: { id }, payload: { part: "0" }, body: { part: "0" }, files: [{ field: "file", filename: "site.zip", contentType: "application/zip", data: file }] });
      expect(sent.status, sent.error).toBe(200);
      await answered(run("stageTransfer", { params: { id } }));
      await answered(run("checkTransferJob", { params: { id }, body: { mode: "migration" } }));
      expect((await until("readTransferJob", id, ["checked", "failed"])).phase).toBe("checked");
      await answered(run("confirmTransferJob", { params: { id }, body: { conflictMode: "overwrite" } }));
      expect((await until("readTransferJob", id, ["finished", "failed"])).phase).toBe("finished");
    };

    const transfer: BootOptions = { features: ["references", "eventsQueue", "transfer"] };

    it.each(SINGLES)("is stored clean in $name, and refused with a script in a link", async (single) => {
      await start({ ...transfer, collectionsUi: uiWith("fields") });
      await answered(set(single, [panel({ text: DIRTY })]));
      const dirty = await exported([single.name]);
      await answered(set(single, [panel({ target: UNSAFE })]));
      const unsafe = await exported([single.name]);

      await start(transfer);
      const kept = [panel({ heading: "Kept" })];
      await answered(set(single, kept));
      await imported(unsafe);
      expect((await state(single)).body).toEqual(kept);
      await imported(dirty);
      expect((await state(single)).body).toMatchObject([{ type: "panel", props: { text: CLEAN } }]);
    }, 120_000);
  });
});
