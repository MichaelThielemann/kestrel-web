import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import type { FieldTypes } from "../field-types";
import { fieldBoundFindings } from "./fieldBoundData";
import { linkDataFindings } from "./linkData";
import { docsAnchor } from "./ruleHelpers";
import { storedHtmlFindings } from "./storedHtmlData";
import { tempDir } from "../../../test-setup/temp-dir.ts";

const DIRTY = '<p>Tide</p><img src="buoy.png" onerror="alert(1)"><script>alert(1)</script>';
const KEPT = '<p>High <strong>tide</strong><br>at &amp; after nine</p><a href="https://example.org" target="_blank">Tables</a>';
const UNSAFE = { type: "external", url: "javascript:alert(1)" };

const model = {
  locales: ["de", "en"],
  types: { exhibits: { kind: "multi", fields: { intro: { type: "richtext", localized: true }, remark: { type: "remark" }, panels: { type: "json" }, notes: { type: "json", localized: true } } } },
};
const cells = { text: { type: "richtext" }, target: { type: "link" }, remark: { type: "remark" } };
const rows = { type: "repeater", options: { max: 3, fields: { ...cells, steps: { type: "repeater", options: { fields: cells } } } } };
const collectionsUi = { exhibits: { fieldOverrides: { panels: rows, notes: rows } } };
const fieldTypes: FieldTypes = { remark: { storage: "json", schema: { type: "object", properties: { html: { type: "string", format: "html" } } } } };

describe("stored texts and values the server does not store again", () => {
  let root = "";
  const declare = (types: FieldTypes) => {
    mkdirSync(join(root, "shared"));
    writeFileSync(join(root, "shared", "field-types.ts"), `export default ${JSON.stringify(types)};\n`);
  };
  let db: ReturnType<typeof createPersistenceSqlite>;

  beforeEach(async () => {
    root = tempDir("kestrel-stored-html-");
    db = createPersistenceSqlite({ file: join(root, "kestrel.db") }, { logger: silentLogger });
    await db.ensureCollection("exhibits", { intro__de: "string", intro__en: "string", remark: "json", panels: "json", notes__de: "json", notes__en: "json" });
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("names the markup, the documents and the languages, in a field, a declared type and rows at any depth", async () => {
    await db.createOne("exhibits", { id: "a", intro__de: DIRTY, intro__en: KEPT, remark: { html: "<h2 onclick=\"x()\">Tide</h2>" }, panels: [{ text: KEPT }, { steps: [{ text: DIRTY }] }] });
    await db.createOne("exhibits", { id: "b", intro__en: KEPT, panels: [{ text: KEPT, remark: { html: KEPT } }, { target: null }], notes__en: [{ remark: { html: "<iframe src=\"https://example.org\"></iframe>" } }] });
    const findings = await storedHtmlFindings(db, root, model, collectionsUi, { fieldTypes });
    expect(findings.map((finding) => [finding.id, finding.severity, finding.message])).toEqual([
      ["data/stored-html:exhibits.intro", "warning", '1 stored value(s) in "exhibits.intro" hold markup that the next save of the field removes (onerror, <script>): a (de)'],
      ["data/stored-html:exhibits.notes", "warning", '1 stored value(s) in "exhibits.notes" hold markup that the next save of the field removes (<iframe>, src): b (en)'],
      ["data/stored-html:exhibits.panels", "warning", '1 stored value(s) in "exhibits.panels" hold markup that the next save of the field removes (onerror, <script>): a'],
      ["data/stored-html:exhibits.remark", "warning", '1 stored value(s) in "exhibits.remark" hold markup that the next save of the field removes (onclick): a'],
    ]);
    expect(findings[0]?.docs).toBe(docsAnchor("stored-html"));
  });

  it("reads a text the admin shows as rich text or as a declared type that holds HTML", async () => {
    await db.ensureCollection("rooms", { note: "string", sign: "string" });
    await db.createOne("rooms", { id: "a", note: DIRTY, sign: DIRTY });
    const rooms = { types: { rooms: { kind: "multi", fields: { note: { type: "text" }, sign: { type: "text" } } } } };
    const shown = { rooms: { fieldOverrides: { note: { type: "richtext" }, sign: { type: "snippet" } } } };
    const snippet: FieldTypes = { snippet: { storage: "richtext", schema: { type: "string", maxLength: 9 } } };
    expect((await storedHtmlFindings(db, root, rooms, shown, { fieldTypes: snippet })).map((finding) => finding.id)).toEqual(["data/stored-html:rooms.note", "data/stored-html:rooms.sign"]);
    declare(snippet);
    expect((await fieldBoundFindings(db, root, rooms, shown)).map((finding) => finding.id)).toEqual(["data/field-bounds:rooms.sign"]);
  });

  it("finds nothing in texts the server keeps, and says why the declared types were not read", async () => {
    await db.createOne("exhibits", { id: "a", intro__de: KEPT, panels: [{ text: KEPT }] });
    expect(await storedHtmlFindings(db, root, model, collectionsUi, { fieldTypes })).toEqual([]);
    const findings = await storedHtmlFindings(db, root, model, collectionsUi, { fieldTypes: {}, unread: "broken field types" });
    expect(findings.map((finding) => finding.id)).toEqual(["data/stored-html:not-checked"]);
    expect(findings[0]?.message).toContain("broken field types");
  });

  it("reads the blocks of a single collection with the block editor, against its own schema when it brings one, and no page", async () => {
    mkdirSync(join(root, "app", "blocks"), { recursive: true });
    writeFileSync(join(root, "app", "blocks", "Panel.vue"), "<script setup lang=\"ts\">\ndefineProps({ text: richtextField(), rows: repeaterField({ fields: { text: richtextField() } }) })\ndefineBlock({ label: 'Panel', slots: ['main'] })\n</script>\n\n<template><p /></template>\n");
    mkdirSync(join(root, "schemas"));
    writeFileSync(join(root, "schemas", "imprint.body.json"), JSON.stringify({ type: "array", items: { type: "object", properties: { html: { type: "string", format: "html" } } } }));
    const body = { type: "json" };
    const singles = { locales: ["de", "en"], types: { pages: { kind: "multi", fields: { body } }, welcome: { kind: "single", fields: { body: { ...body, localized: true } } }, imprint: { kind: "single", fields: { body } }, plain: { kind: "single", fields: { body } } } };
    const panel = (text: string, slots?: Record<string, unknown>) => ({ type: "panel", props: { text: KEPT, rows: [{ text }] }, ...(slots === undefined ? {} : { slots }) });
    await db.ensureCollection("welcome", { body__de: "json", body__en: "json" });
    for (const name of ["pages", "imprint", "plain"]) await db.ensureCollection(name, { body: "json" });
    await db.createOne("welcome", { id: "welcome", body__de: [panel(KEPT)], body__en: [{ type: "ticker", props: { text: DIRTY } }, panel(KEPT, { main: [panel(DIRTY)] })] });
    for (const name of ["pages", "plain"]) await db.createOne(name, { id: name, body: [panel(DIRTY)] });
    await db.createOne("imprint", { id: "imprint", body: [{ html: DIRTY }] });
    const ui = { pages: { editor: "blocks" }, welcome: { editor: "blocks" }, imprint: { editor: "blocks" } };
    const messages = (await storedHtmlFindings(db, root, singles, ui, { fieldTypes: {} })).map((finding) => finding.message);
    expect(messages).toEqual([
      '1 stored value(s) in "welcome.body" hold markup that the next save of the field removes (onerror, <script>): welcome (en)',
      '1 stored value(s) in "imprint.body" hold markup that the next save of the field removes (onerror, <script>): imprint',
    ]);
  });

  it("names a field whose schema the server cannot use, and still checks the others", async () => {
    await db.ensureCollection("rooms", { note: "string", card: "json", sign: "json", quote: "json" });
    await db.createOne("rooms", { id: "a", note: DIRTY, card: { html: DIRTY }, sign: { html: DIRTY }, quote: { html: DIRTY } });
    const rooms = { types: { rooms: { kind: "multi", fields: { note: { type: "richtext" }, card: { type: "json" }, sign: { type: "sign" }, quote: { type: "remark" } } } } };
    const html = { type: "string", format: "html" };
    const unusable: FieldTypes = {
      ...fieldTypes,
      card: { storage: "json", schema: { $defs: { text: html }, properties: { html: { $ref: "#/$defs/text" } } } },
      sign: { storage: "json", schema: { if: { type: "object" }, then: { properties: { html } } } },
    };
    const findings = await storedHtmlFindings(db, root, rooms, { rooms: { fieldOverrides: { card: { type: "card" } } } }, { fieldTypes: unusable });
    expect(findings.map((finding) => finding.id)).toEqual(["data/stored-html:rooms.card:not-checked", "data/stored-html:rooms.note", "data/stored-html:rooms.quote", "data/stored-html:rooms.sign:not-checked"]);
    expect(findings[0]?.message).toMatch(/^the stored values in "rooms\.card" were not checked for markup the server removes: rooms\.card: .*"\$ref"/);
    expect(findings[3]?.message).toMatch(/^the stored values in "rooms\.sign" were not checked .*then/);
  });

  it("names rows with a value their field does not take, apart from a refused link address the rule of link targets names", async () => {
    await db.createOne("exhibits", { id: "above", panels: [{}, {}, {}, {}] });
    await db.createOne("exhibits", { id: "unsafe", panels: [{ target: UNSAFE }, { steps: [{ target: UNSAFE }] }] });
    await db.createOne("exhibits", { id: "text", panels: [{ target: UNSAFE }, { steps: [{ text: ["Tide"] }] }] });
    await db.createOne("exhibits", { id: "spaced", notes__de: [{ target: { type: "external", url: " https://example.org" } }] });
    await db.createOne("exhibits", { id: "object", notes__en: { first: { text: "Tide" } } });
    declare(fieldTypes);
    const findings = await fieldBoundFindings(db, root, model, collectionsUi);
    expect(findings.map((finding) => [finding.id, finding.message])).toEqual([
      ["data/field-bounds:exhibits.panels", '1 stored value(s) in "exhibits.panels" are outside what the field declares (must NOT have more than 3 items): above'],
      ["data/field-bounds:exhibits.panels (steps.text)", '1 stored value(s) in "exhibits.panels (steps.text)" are outside what the field declares (must be string): text'],
      ["data/field-bounds:exhibits.notes (target.url)", '1 stored value(s) in "exhibits.notes (target.url)" are outside what the field declares (must be an address that starts with http:, https:, mailto:, tel:, /, # or ?): spaced (de)'],
      ["data/field-bounds:exhibits.notes", '1 stored value(s) in "exhibits.notes" are outside what the field declares (must be array): object (en)'],
    ]);
    expect((await linkDataFindings(db, model)).map((finding) => finding.message)).toEqual(['3 stored link(s) in "exhibits.panels" point at a target other than http(s), mailto, tel or a site-relative path: text, unsafe']);
  });
});
