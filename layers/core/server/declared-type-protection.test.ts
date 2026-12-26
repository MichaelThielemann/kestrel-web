import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { silentLogger } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { tempDir } from "../../../test-setup/temp-dir.ts";
import type { ContentModelType } from "#kestrel/pipelines";
import type { SerializedFieldOverride } from "../collections-ui";
import type { SerializedField } from "../app/types/kestrel";
import { blockSchema } from "../block-schema";
import type { FieldTypes } from "../field-types";
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from "./__fixtures__/boot-preset";

type Values = Record<string, unknown>;

const DIRTY = "<p>High tide</p><script>alert(1)</script>";
const CLEAN = "<p>High tide</p>";
const UNSAFE = { type: "external", url: "javascript:alert(1)" };
const SAFE = { type: "external", url: "https://example.org/tides" };

const html = { type: "string", format: "html" };
const either = { oneOf: [{ type: "object", properties: { type: { const: "note" }, html } }, { type: "object", properties: { type: { const: "quote" }, html, by: { type: "string" } }, required: ["by"] }] };

const fieldTypes: FieldTypes = {
  either: { storage: "json", schema: either },
  marked: { storage: "json", schema: { type: "object", properties: { type: { const: "note" }, html } } },
  mixed: { storage: "json", schema: { anyOf: [...either.oneOf, html] } },
  lines: { storage: "json", schema: { type: ["array", "null"], maxItems: 2 } },
  target: { storage: "json", schema: { type: ["object", "null"] } },
  motto: { storage: "text", schema: { type: ["string", "null"], maxLength: 80 } },
  loose: { storage: "json", schema: { anyOf: [{ type: "object", properties: { html } }, { type: "string" }] } },
  passage: { storage: "richtext", schema: { anyOf: [{ ...html, maxLength: 9 }, { type: "string", maxLength: 80 }] } },
};
const UNIONS = ["either", "marked", "mixed"];

const cell = (type: string): SerializedField => ({ type, required: false, unique: false });
const rows = { type: "repeater", options: { fields: { text: { type: "richtext" }, target: { type: "link" } } } };

const exhibits: ContentModelType<string> = {
  kind: "multi",
  fields: {
    name: { type: "text", required: true },
    status: { type: "enum", options: ["draft", "published"], required: true },
    ...Object.fromEntries(UNIONS.flatMap((type) => [[type, { type }], [`${type}Shown`, { type: "json" }], [`${type}Rows`, { type: "json" }]])),
    lines: { type: "lines" },
    target: { type: "target" },
    motto: { type: "motto" },
    intro: { type: "richtext" },
    passage: { type: "passage" },
  },
};
const fieldOverrides: Record<string, SerializedFieldOverride> = {
  ...Object.fromEntries(UNIONS.flatMap((type) => [[`${type}Shown`, { type }], [`${type}Rows`, { type: "repeater", options: { fields: { cell: { type } } } }]])),
  lines: rows,
  target: { type: "link" },
  motto: { type: "richtext" },
  intro: { type: "loose" },
};

describe("what the server stores of a declared field type", () => {
  let appRoot: string;
  let preset: BootedPreset | undefined;
  let headers: Record<string, string> = {};

  const start = async (options: BootOptions = {}): Promise<void> => {
    preset = await bootPlaygroundPreset(appRoot, { roles: { admin: ["*"] }, anonymous: ["media.read"] }, {
      collections: { exhibits },
      collectionsUi: { exhibits: { label: { singular: "Exhibit", plural: "Exhibits" }, workflow: { field: "status", live: "published", draft: "draft" }, fieldOverrides } },
      fieldTypes,
      logger: silentLogger,
      ...options,
    });
    headers = await preset.login("admin", ADMIN_PASSWORD);
  };

  const run = async (pipeline: string, input: { params?: Record<string, string>; body?: Values }): Promise<{ status: number; error: string | undefined; result: Values }> => {
    if (preset === undefined) throw new Error("expected a booted server");
    const answer = await preset.call(pipeline, pipeline, { headers, query: { locale: "de" }, ...input });
    return { status: answer.status, error: answer.error, result: boundaryCast<Values>(answer.result ?? {}, "host") };
  };

  const storedField = async (field: string, value: unknown): Promise<unknown> => {
    const { status, error, result } = await run("createExhibits", { body: { locale: "de", name: "Tides", status: "draft", [field]: value } });
    if (status !== 200) return { refused: status, names: (error ?? "").includes(`exhibits.${field}`) };
    return (await run("readAnyExhibits", { params: { id: String(result.id) } })).result[field];
  };

  let page = 0;
  const storedProp = async (block: string, value: unknown): Promise<unknown> => {
    const body = [{ id: "b1", type: block, props: { cell: value } }];
    page += 1;
    const { status, error, result } = await run("createPage", { body: { locale: "de", title: "Tides", slug: `tides-${page}`, status: "draft", body } });
    if (status !== 200) return { refused: status, names: (error ?? "").includes("pages.body") };
    const read = boundaryCast<{ props: Values }[]>((await run("readAnyPage", { params: { id: String(result.id) } })).result.body, "host");
    return read[0]?.props.cell;
  };

  const REFUSED = { refused: 400, names: true };

  beforeEach(() => {
    appRoot = tempDir("kestrel-web-declared-types-");
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = join(appRoot, "pages.body.json");
    writeFileSync(process.env.KESTREL_BLOCK_SCHEMA, JSON.stringify(blockSchema(UNIONS.map((name) => ({ name, fields: { cell: cell(name) } })), fieldTypes)));
  });

  afterEach(async () => {
    await preset?.kestrel.stop();
    preset = undefined;
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it.each(UNIONS)("sanitizes or refuses a value of a union that marks HTML, one without a type member included: %s", async (type) => {
    await start();
    const untyped = type === "either" ? REFUSED : { html: CLEAN };
    const places: Record<string, (value: unknown) => Promise<unknown>> = {
      "a block": (value) => storedProp(type, value),
      "a field of the type": (value) => storedField(type, value),
      "a json field shown as the type": (value) => storedField(`${type}Shown`, value),
      "a row": async (value) => {
        const stored = await storedField(`${type}Rows`, [{ cell: value }]);
        return Array.isArray(stored) ? boundaryCast<{ cell: unknown }[]>(stored, "host")[0]?.cell : stored;
      },
    };
    for (const [place, stored] of Object.entries(places)) {
      expect(await stored({ type: "note", html: DIRTY }), place).toEqual({ type: "note", html: CLEAN });
      expect(await stored({ html: DIRTY }), `${place}, without a type`).toEqual(untyped);
      expect(await stored({ type: "other", html: DIRTY }), `${place}, of an unknown type`).toEqual(REFUSED);
      expect(await stored([DIRTY]), `${place}, a list`).toEqual(REFUSED);
      if (type === "mixed") expect(await stored(DIRTY), `${place}, a text`).toBe(CLEAN);
    }
  }, 60_000);

  it("protects a field of a declared type as the type the admin shows it as, and still holds it to its own schema", async () => {
    await start();
    expect(await storedField("lines", [{ text: DIRTY, target: SAFE }])).toEqual([{ text: CLEAN, target: SAFE }]);
    expect(await storedField("lines", [{ target: UNSAFE }])).toEqual(REFUSED);
    expect(await storedField("lines", [{}, {}, {}])).toEqual(REFUSED);
    expect(await storedField("target", SAFE)).toEqual(SAFE);
    expect(await storedField("target", UNSAFE)).toEqual(REFUSED);
    expect(await storedField("motto", DIRTY)).toBe(CLEAN);
    expect(await storedField("motto", "a".repeat(81))).toEqual(REFUSED);
  }, 60_000);

  it("sanitizes a field stored as rich text as a whole, whatever its type or the type it is shown as says about a text", async () => {
    await start();
    expect(await storedField("intro", DIRTY)).toBe(CLEAN);
    expect(await storedField("passage", DIRTY)).toBe(CLEAN);
    expect(await storedField("passage", "a".repeat(81))).toEqual(REFUSED);
  }, 60_000);
});
