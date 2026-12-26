import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isBinaryResult, silentLogger } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { contentTypes } from "../../../playground/shared/model";
import { tempDir } from "../../../test-setup/temp-dir.ts";
import type { ContentModelType } from "#kestrel/pipelines";
import type { CollectionUi } from "../collections-ui";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from "./__fixtures__/boot-preset";

type Values = Record<string, unknown>;

interface Answer {
  status: number;
  error: string | undefined;
  result: Values;
}

const DIRTY = '<p>High <em>tide</em></p><img src="buoy.png" onerror="alert(1)"><script>alert(1)</script>';
const CLEAN = '<p>High <em>tide</em></p><img src="buoy.png" />';
const SAFE = { type: "external", url: "https://example.org/tides" };
const UNSAFE = { type: "external", url: "javascript:alert(1)" };

const row = (text: unknown, target: unknown = SAFE): Values => ({ heading: "Tides", text, target, steps: [{ text, target }] });

const TEXTS: [string, (text: string) => unknown][] = [
  ["a row", (text) => [{ text }]],
  ["a row in a row", (text) => [{ steps: [{ text }] }]],
];

const REFUSED: [string, unknown][] = [
  ["a link with a script", [{ target: UNSAFE }]],
  ["a link with a script in a row in a row", [{ steps: [{ target: UNSAFE }] }]],
  ["a link whose address is a list", [{ target: { type: "external", url: [UNSAFE.url] } }]],
  ["a link that is a text", [{ target: UNSAFE.url }]],
  ["rich text that is a list", [{ text: [DIRTY] }]],
  ["rich text that is a list in a row in a row", [{ steps: [{ text: [DIRTY] }] }]],
  ["rows that are an object", { first: { text: DIRTY } }],
  ["rows in a row that are an object", [{ steps: { first: { text: DIRTY } } }]],
];

const rowFields = {
  heading: { type: "text" },
  text: { type: "richtext" },
  target: { type: "link" },
  steps: { type: "repeater", options: { fields: { text: { type: "richtext" }, target: { type: "link" } } } },
};

const exhibits: ContentModelType<string> = {
  kind: "multi",
  fields: { name: { type: "text", required: true }, status: { type: "enum", options: ["draft", "published"], required: true }, panels: { type: "json" }, notes: { type: "json", localized: true }, intro: { type: "richtext" } },
};
const uncheckedExhibits: ContentModelType<string> = { ...exhibits, fields: { ...exhibits.fields, intro: { type: "text" } } };
const loose = { storage: "json" as const, schema: { anyOf: [{ type: "object", properties: { html: { type: "string", format: "html" } } }, { type: "string" }] } };
const cabinet: ContentModelType<string> = { kind: "single", fields: { panels: { type: "json" } } };
const settings: ContentModelType<string> = { ...contentTypes.settings, fields: { ...contentTypes.settings.fields, panels: { type: "json" } } };

const repeater = { type: "repeater", options: { fields: rowFields } };
const uiWith = (fieldOverrides: CollectionUi["fieldOverrides"]): Record<string, CollectionUi> => ({
  exhibits: { label: { singular: "Exhibit", plural: "Exhibits" }, workflow: { field: "status", live: "published", draft: "draft" }, ...(fieldOverrides === undefined ? {} : { fieldOverrides: { ...fieldOverrides, notes: fieldOverrides.panels ?? {}, intro: { type: "loose" } } }) },
  cabinet: { label: { singular: "Cabinet" }, ...(fieldOverrides === undefined ? {} : { fieldOverrides }) },
  settings: { label: { singular: "Settings" }, ...(fieldOverrides === undefined ? {} : { fieldOverrides }) },
});

const ROLES = { roles: { admin: ["*"] }, anonymous: ["media.read"] };

describe("rich text and links in the rows of a collection's repeater", () => {
  let appRoot: string;
  let preset: BootedPreset | undefined;
  let headers: Record<string, string> = {};

  const start = async (options: BootOptions = {}, shownAsRepeater = true): Promise<void> => {
    await preset?.kestrel.stop();
    preset = undefined;
    preset = await bootPlaygroundPreset(appRoot, ROLES, {
      collections: { exhibits: shownAsRepeater ? exhibits : uncheckedExhibits, cabinet, settings },
      fieldTypes: { loose },
      collectionsUi: uiWith(shownAsRepeater ? { panels: repeater } : undefined),
      logger: silentLogger,
      ...options,
    });
    headers = await preset.login("admin", ADMIN_PASSWORD);
  };

  const run = async (pipeline: string, input: { params?: Record<string, string>; query?: Values; body?: Values } = {}): Promise<Answer> => {
    if (preset === undefined) throw new Error("expected a booted server");
    const answer = await preset.call(pipeline, pipeline, { headers, ...input, query: { locale: "de", ...input.query } });
    return { status: answer.status, error: answer.error, result: boundaryCast<Values>(answer.result ?? {}, "host") };
  };

  const answered = async (answer: Promise<Answer>): Promise<Values> => {
    const { status, error, result } = await answer;
    expect(status, error).toBe(200);
    return result;
  };

  const read = (id: string, locale = "de") => answered(run("readAnyExhibits", { params: { id }, query: { locale } }));
  const version = async (id: string): Promise<string> => String((await read(id)).updatedAt);

  const create = (values: Values): Promise<Answer> => run("createExhibits", { body: { locale: "de", name: "Tide tables", status: "draft", ...values } });
  const created = async (values: Values = {}): Promise<string> => String((await answered(create(values))).id);
  const update = async (id: string, values: Values, locale = "de"): Promise<Answer> =>
    run("updateExhibits", { params: { id }, query: { locale, expectedUpdatedAt: await version(id) }, body: { locale, ...values } });

  const saveCopy = async (id: string, values: Values): Promise<Answer> =>
    run("saveExhibitsWorkingCopy", { params: { id }, query: { expectedUpdatedAt: await version(id) }, body: { locale: "de", name: "Tide tables", ...values } });
  const copyOf = (id: string) => answered(run("exhibitsWorkingCopy", { params: { id } }));
  const applyCopy = async (id: string): Promise<Answer> => run("applyExhibitsWorkingCopy", { params: { id }, query: { expectedUpdatedAt: String((await copyOf(id)).updatedAt) } });

  const restoreFirstVersion = async (id: string): Promise<Answer> => {
    const { items } = await answered(run("exhibitsRevisions", { params: { id } }));
    const [first] = boundaryCast<{ id: string; createdAt: number }[]>(items, "host").sort((a, b) => a.createdAt - b.createdAt);
    return run("restoreExhibitsRevision", { params: { id, revisionId: first?.id ?? "" }, query: { expectedUpdatedAt: await version(id) }, body: {} });
  };

  const restoreFromTrash = async (id: string): Promise<Answer> => {
    const { items } = await answered(run("listExhibitsTrash"));
    const entry = boundaryCast<{ id: string; documentId: string }[]>(items, "host").find((item) => item.documentId === id);
    return run("restoreExhibitsFromTrash", { params: { entry: entry?.id ?? "" }, body: {} });
  };

  const expectRefused = (answer: Answer, field: string): void => {
    expect(answer.status, answer.error).toBe(400);
    expect(answer.error).toContain(field);
  };

  beforeEach(() => {
    appRoot = tempDir("kestrel-web-row-protection-");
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

  it("sanitizes the text and refuses the link when an entry is created, changed and translated", async () => {
    await start();
    for (const [place, holding] of TEXTS) {
      const [panels, cleaned] = [holding(DIRTY), holding(CLEAN)];
      const id = await created({ panels });
      expect((await read(id)).panels, `${place}, created`).toEqual(cleaned);
      const other = await created();
      await answered(update(other, { panels }));
      expect((await read(other)).panels, `${place}, changed`).toEqual(cleaned);
      await answered(update(other, { notes: panels }, "en"));
      expect((await read(other, "en")).notes, `${place}, translated`).toEqual(cleaned);
    }
    const id = await created();
    for (const [what, panels] of REFUSED) {
      const answers = [["exhibits.panels", await create({ panels })], ["exhibits.panels", await update(id, { panels })], ["exhibits.notes", await update(id, { notes: panels }, "en")]] as const;
      for (const [field, answer] of answers) {
        expect(answer.status, `${what}, ${field}`).toBe(400);
        expectRefused(answer, field);
      }
    }
    expect(await read(id)).not.toHaveProperty("panels", expect.anything());
  }, 60_000);

  it("keeps the values the editor sends, null and a missing one included", async () => {
    await start();
    const panels = [row(CLEAN), row(null, null), { steps: null }, {}, { target: { type: "internal", collection: "pages", id: "start", hash: "top", label: "Start" } }];
    expect((await read(await created({ panels }))).panels).toEqual(panels);
    expect((await read(await created({ panels: null }))).panels ?? null).toBeNull();
    expect((await read(await created({ panels: [] }))).panels).toEqual([]);
  }, 60_000);

  it("sanitizes the text and refuses the link in a single collection and in the settings", async () => {
    await start();
    for (const [name, get] of [["Cabinet", "getCabinet"], ["Settings", "getSettings"]] as const) {
      const state = async (): Promise<Values> => (await run(get)).result;
      const others = name === "Settings" ? { title: "Tide tables", mounts: { blog: null } } : {};
      const set = async (panels: unknown): Promise<Answer> => run(`set${name}`, { query: { expectedUpdatedAt: String((await state()).updatedAt ?? 0) }, body: { locale: "de", ...others, panels } });
      await answered(set([row(DIRTY)]));
      expect((await state()).panels, name).toEqual([row(CLEAN)]);
      for (const [what, panels] of REFUSED) {
        const answer = await set(panels);
        expect(answer.status, `${name}: ${what}`).toBe(400);
        expectRefused(answer, `${name.toLowerCase()}.panels`);
      }
      expect((await state()).panels, name).toEqual([row(CLEAN)]);
    }
  }, 60_000);

  it("sanitizes the text and refuses the link in a working copy, when it is saved and when it is applied", async () => {
    await start({ workingCopy: true }, false);
    const [text, link] = [await created({ status: "published", panels: [] }), await created({ status: "published", panels: [] })];
    await answered(saveCopy(text, { panels: [row(DIRTY)] }));
    await answered(saveCopy(link, { panels: [row(CLEAN, UNSAFE)] }));

    await start({ workingCopy: true });
    await answered(applyCopy(text));
    expect((await read(text)).panels).toEqual([row(CLEAN)]);
    expectRefused(await applyCopy(link), "exhibits.panels");
    expect((await read(link)).panels).toEqual([]);

    const fresh = await created({ status: "published", panels: [] });
    await answered(saveCopy(fresh, { panels: [row(DIRTY)] }));
    expect((await copyOf(fresh)).snapshot).toMatchObject({ panels: [row(CLEAN)] });
    expectRefused(await saveCopy(fresh, { panels: [row(CLEAN, UNSAFE)] }), "exhibits.panels");
  }, 60_000);

  it("sanitizes the text and refuses the link of a version and of an entry from the trash that were stored unchecked", async () => {
    await start({}, false);
    const [text, link, gone, goneLink] = [await created({ panels: [row(DIRTY)] }), await created({ panels: [row(CLEAN, UNSAFE)] }), await created({ panels: [row(DIRTY)] }), await created({ panels: [row(CLEAN, UNSAFE)] })];
    for (const id of [text, link]) {
      await new Promise((done) => setTimeout(done, 5));
      await answered(update(id, { panels: [] }));
    }

    await start();
    await answered(restoreFirstVersion(text));
    expect((await read(text)).panels).toEqual([row(CLEAN)]);
    expectRefused(await restoreFirstVersion(link), "exhibits.panels");
    expect((await read(link)).panels).toEqual([]);

    for (const id of [gone, goneLink]) await answered(run("deleteExhibits", { params: { id } }));
    await answered(restoreFromTrash(gone));
    expect((await read(gone)).panels).toEqual([row(CLEAN)]);
    expectRefused(await restoreFromTrash(goneLink), "exhibits.panels");
  }, 60_000);

  it("publishes and renames an entry stored unchecked without judging the rows the save does not carry", async () => {
    await start({}, false);
    const id = await created({ panels: [row(DIRTY, UNSAFE)] });
    await start();
    await answered(update(id, { status: "published" }));
    await answered(update(id, { name: "Tides" }));
    expect((await read(id)).panels).toEqual([row(DIRTY, UNSAFE)]);
    await answered(update(id, { name: "Tides", panels: [row(DIRTY)] }));
    expect((await read(id)).panels).toEqual([row(CLEAN)]);
  }, 60_000);

  describe("in an import", () => {
    const until = async (pipeline: string, id: string, phases: readonly string[]): Promise<Values> => {
      const deadline = Date.now() + 30_000;
      for (;;) {
        await preset?.kestrel.run("advanceTransfers", { trigger: { kind: "cron", name: "advanceTransfers" } });
        const current = await answered(run(pipeline, { params: { id } }));
        if (phases.includes(String(current.phase)) || Date.now() > deadline) return current;
        await new Promise((done) => setTimeout(done, 50));
      }
    };

    const exported = async (): Promise<Uint8Array> => {
      const id = String((await answered(run("startTransferExport", { body: { content: ["exhibits", "cabinet"] } }))).id);
      expect((await until("readTransferExport", id, ["finished", "failed"])).phase).toBe("finished");
      const part = await preset?.kestrel.run("downloadTransferExport", { trigger: { kind: "http", name: "downloadTransferExport" }, headers, params: { id }, payload: { part: 0 }, query: { part: "0" } });
      if (part === undefined || !isBinaryResult(part.result)) throw new Error(`expected the export part, got ${part?.status} ${part?.error ?? ""}`);
      return part.result.data;
    };

    const imported = async (file: Uint8Array): Promise<string> => {
      const id = String((await answered(run("createTransferUpload", { body: { size: file.length, sha256: createHash("sha256").update(file).digest("hex") } }))).id);
      const sent = await preset?.kestrel.run("uploadTransferPart", { trigger: { kind: "http", name: "uploadTransferPart" }, headers, params: { id }, payload: { part: "0" }, body: { part: "0" }, files: [{ field: "file", filename: "site.zip", contentType: "application/zip", data: file }] });
      expect(sent?.status, sent?.error).toBe(200);
      await answered(run("stageTransfer", { params: { id } }));
      await answered(run("checkTransferJob", { params: { id }, body: { mode: "migration" } }));
      expect((await until("readTransferJob", id, ["checked", "failed"])).phase).toBe("checked");
      await answered(run("confirmTransferJob", { params: { id }, body: { conflictMode: "overwrite" } }));
      expect((await until("readTransferJob", id, ["finished", "failed"])).phase).toBe("finished");
      return JSON.stringify(await answered(run("readTransferReport", { params: { id } })));
    };

    const transfer: BootOptions = { features: ["eventsQueue", "transfer"] };

    it("sanitizes the text and refuses the link", async () => {
      await start(transfer, false);
      const [text, link] = [await created({ panels: [row(DIRTY)], intro: DIRTY }), await created({ panels: [row(CLEAN, UNSAFE)] })];
      await answered(run("setCabinet", { query: { expectedUpdatedAt: "0" }, body: { locale: "de", panels: [row(DIRTY)] } }));
      const file = await exported();
      for (const id of [text, link]) await answered(update(id, { panels: [], intro: "" }));
      await answered(run("setCabinet", { query: { expectedUpdatedAt: String((await run("getCabinet")).result.updatedAt) }, body: { locale: "de", panels: [] } }));

      await start(transfer);
      const report = await imported(file);
      expect(await read(text)).toMatchObject({ panels: [row(CLEAN)], intro: CLEAN });
      expect((await run("getCabinet")).result.panels).toEqual([row(CLEAN)]);
      expect((await read(link)).panels).toEqual([]);
      expect(report).toContain("exhibits.panels");
    }, 120_000);
  });
});
