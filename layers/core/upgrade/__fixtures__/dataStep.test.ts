import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import type { FieldType } from "@michaelthielemann/kestrel-contracts/persistence2";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { runUpgradeCli } from "@michaelthielemann/kestrel-upgrade/plugin";
import type { UpgradeReport } from "@michaelthielemann/kestrel-upgrade";
import { createLayerPlugin } from "../plugin";
import { cleanupAllFixtures, materializeFixture } from "./materialize";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";

const execFileAsync = promisify(execFile);

function renameToUnderscore(dir: string): void {
  const file = join(dir, "shared", "model.ts");
  const source = readFileSync(file, "utf8");
  const patched = source.replace('titlePosition: { type: "enum"', '_titlePosition: { type: "enum"');
  if (patched === source) throw new Error("fixture no longer has settings.titlePosition to rename");
  writeFileSync(file, patched);
}

function inserted(dir: string, name: string, before: string, text: string): void {
  const file = join(dir, name);
  const source = readFileSync(file, "utf8");
  const at = source.indexOf(before);
  if (at === -1) throw new Error(`${name} of the fixture no longer has ${before}`);
  writeFileSync(file, `${source.slice(0, at)}${text}${source.slice(at)}`);
}

function declareRichText(dir: string): void {
  inserted(dir, "shared/model.ts", "} satisfies Record<string, ContentType>;", `
  exhibits: { kind: "multi", fields: { title: { type: "text" }, intro: { type: "richtext", localized: true }, remark: { type: "remark" }, note: { type: "text" }, sign: { type: "text" }, body: { type: "richtext" }, panels: { type: "json" }, notes: { type: "json", localized: true } } },
  welcome: { kind: "single", fields: { body: { type: "json", localized: true } } },
  imprint: { kind: "single", fields: { body: { type: "json" } } },
`);
  inserted(dir, "shared/model.ts", '"text" | "richtext"', '"remark" | ');
  const cells = '{ text: { type: "richtext" }, remark: { type: "remark" } }';
  const rows = `{ type: "repeater", options: { fields: { ...${cells}, steps: { type: "repeater", options: { fields: ${cells} } } } } }`;
  const label = '{ singular: { en: "Entry", de: "Eintrag" }, plural: { en: "Entries", de: "Einträge" } }';
  inserted(dir, "shared/collections-ui.ts", "  pages: {", `  exhibits: { label: ${label}, icon: "file-text", fieldOverrides: { note: { type: "richtext" }, sign: { type: "snippet" }, panels: ${rows}, notes: ${rows} } },
  welcome: { label: ${label}, icon: "file-text", editor: "blocks" },
  imprint: { label: ${label}, icon: "file-text", editor: "blocks" },
`);
  const html = { type: "string", format: "html" };
  writeFileSync(join(dir, "shared", "field-types.ts"), `export default ${JSON.stringify({ remark: { storage: "json", schema: { type: "object", properties: { html } } }, snippet: { storage: "richtext", schema: html } })};\n`);
  inserted(dir, "kestrel.config.ts", 'import collectionsUi from', 'import fieldTypes from "./shared/field-types";\n');
  inserted(dir, "kestrel.config.ts", "  collectionsUi,\n", "  fieldTypes,\n");
  mkdirSync(join(dir, "schemas"));
  writeFileSync(join(dir, "schemas", "exhibits.body.json"), JSON.stringify({ type: "string" }));
  writeFileSync(join(dir, "schemas", "imprint.body.json"), JSON.stringify({ type: "array", items: { type: "object", properties: { html } } }));
  writeFileSync(join(dir, "app", "blocks", "Panel.vue"), "<script setup lang=\"ts\">\ndefineProps({ text: richtextField(), rows: repeaterField({ fields: { text: richtextField() } }) })\ndefineBlock({ label: 'Panel', slots: ['main'] })\n</script>\n\n<template><p /></template>\n");
}

async function prepare(options: { underscore?: boolean; richText?: boolean } = {}): Promise<string> {
  const dir = materializeFixture("site-3.0");
  if (options.underscore === true) renameToUnderscore(dir);
  if (options.richText === true) declareRichText(dir);
  const nuxtBin = join(dir, "node_modules", ".bin", "nuxt");
  await execFileAsync(nuxtBin, ["prepare", dir], { cwd: dir, env: { ...process.env, NUXT_TELEMETRY_DISABLED: "1" } });
  return dir;
}

async function seedDb(dir: string, columns: Record<string, FieldType>, row?: Record<string, unknown>): Promise<string> {
  const file = join(dir, `kestrel-${Object.keys(columns).join("-")}-${row === undefined ? "empty" : "row"}.db`);
  const db = createPersistenceSqlite({ file }, { logger: silentLogger });
  try {
    await db.ensureCollection("settings", columns);
    if (row !== undefined) await db.createOne("settings", row);
  } finally {
    db.close();
  }
  return file;
}

async function runData(dir: string, dbFile: string, outFile: string): Promise<UpgradeReport & { underscoreFields: Record<string, Record<string, number | null>> }> {
  const lines: string[] = [];
  await runUpgradeCli(["data", "--db", dbFile, "--root", dir, "--out", outFile, "--json"], { plugins: [createLayerPlugin()], stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) });
  return boundaryCast<UpgradeReport & { underscoreFields: Record<string, Record<string, number | null>> }>(JSON.parse(lines.join("\n")), "json");
}

afterEach(() => {
  cleanupAllFixtures();
});

describe("dataModel(), verified against a real data report", () => {
  it("data --db counts the stored values of a field whose name starts with an underscore", async () => {
    const dir = await prepare({ underscore: true });
    const outFile = join(dir, "report.json");
    const none = await runData(dir, await seedDb(dir, { _titlePosition: "string" }), outFile);
    expect(none.tiers.data).toBe("done");
    expect(none.underscoreFields["settings._titlePosition"]).toEqual({ unlocalized: 0 });

    const one = await runData(dir, await seedDb(dir, { _titlePosition: "string" }, { _titlePosition: "suffix" }), outFile);
    expect(one.underscoreFields["settings._titlePosition"]).toEqual({ unlocalized: 1 });
  }, 60_000);

  it("data --db lists a stored address longer than the bound of an address", async () => {
    const dir = await prepare();
    const file = join(dir, "kestrel-long-address.db");
    const db = createPersistenceSqlite({ file }, { logger: silentLogger });
    try {
      await db.ensureCollection("pages", { slug__en: "string", slug__de: "string", title__en: "string", status__en: "string" });
      await db.createOne("pages", { id: "p1", slug__en: "a".repeat(256), title__en: "Long", status__en: "draft" });
      await db.createOne("pages", { id: "p2", slug__en: "a".repeat(255), title__en: "Short", status__en: "draft" });
    } finally {
      db.close();
    }
    const report = await runData(dir, file, join(dir, "report.json"));
    const findings = report.findings.filter((f) => f.rule === "data/slug-length");
    expect(findings.map((f) => f.where.path)).toEqual(["pages"]);
    expect(findings[0]?.message).toContain("p1 (slug__en, 256 characters)");
    expect(findings[0]?.message).not.toContain("p2");
  }, 60_000);

  it("data --db lists a live page with an empty required field and leaves the database as it was", async () => {
    const dir = await prepare();
    const file = join(dir, "kestrel-required.db");
    const db = createPersistenceSqlite({ file }, { logger: silentLogger });
    try {
      await db.ensureCollection("pages", { slug__en: "string", title__en: "string", status__en: "string" });
      await db.createOne("pages", { id: "p1", slug__en: "about", title__en: "", status__en: "published" });
    } finally {
      db.close();
    }
    const before = readFileSync(file);
    const report = await runData(dir, file, join(dir, "report.json"));
    const findings = report.findings.filter((f) => f.rule === "data/required-gaps");
    expect(findings.map((f) => f.where.path)).toEqual(["pages"]);
    expect(findings[0]?.message).toContain("(p1, en): title");
    expect(readFileSync(file).equals(before)).toBe(true);
  }, 60_000);

  it("data --db names each published translation that only the default language hides from search engines or fills", async () => {
    const dir = materializeFixture("site-3.0");
    inserted(dir, "shared/model.ts", "  pages: {", `  blog: { kind: "multi", mount: true, fields: { slug: { type: "slug", required: true, localized: true }, title: { type: "text", required: true, localized: true }, seo: { type: "json", localized: true }, status: { type: "enum", options: ["draft", "published"], required: true, localized: true } } },\n`);
    const dbFile = join(dir, "kestrel-translations.db");
    const db = createPersistenceSqlite({ file: dbFile }, { logger: silentLogger });
    const both = (field: string, type: FieldType) => ({ [`${field}__en`]: type, [`${field}__de`]: type });
    const texts = { ...both("slug", "string"), ...both("title", "string"), ...both("status", "string"), ...both("seo", "json") };
    const live = (id: string) => ({ id, slug__en: id, slug__de: id, title__en: id, title__de: id, status__en: "published", status__de: "published" });
    try {
      await db.ensureCollection("pages", { ...texts, ...both("body", "json") });
      await db.ensureCollection("blog", texts);
      await db.createOne("pages", { ...live("hidden"), seo__en: { noindex: true } });
      await db.createOne("pages", { ...live("own"), seo__en: { noindex: true }, seo__de: { noindex: true } });
      await db.createOne("pages", { ...live("gap"), body__en: [{ id: "b1", type: "prose", props: {} }] });
      await db.createOne("pages", { ...live("draft"), seo__en: { noindex: true }, status__de: "draft" });
      await db.createOne("blog", { ...live("entry"), seo__en: { noindex: true } });
    } finally {
      db.close();
    }
    const report = await runData(dir, dbFile, join(dir, "report.json"));
    const found = (rule: string) => report.findings.filter((finding) => finding.rule === rule).flatMap(({ message }) => [...message.matchAll(/(\w+) \(de\)/g)].map(([, id]) => id)).sort();
    expect(found("data/inherited-noindex")).toEqual(["entry", "hidden"]);
    expect(found("data/inherited-values")).toEqual(["gap"]);
  }, 60_000);

  it("data --db names a field whose column holds the other kind of type than content-default stores it as", async () => {
    const dir = await prepare();
    const dbFile = await seedDb(dir, { titleSeparator: "number", title__en: "string" });
    const report = await runData(dir, dbFile, join(dir, "report.json"));
    const findings = report.findings.filter((f) => f.rule === "data/column-type");
    expect(findings.map((f) => f.where.path)).toEqual(["settings.titleSeparator"]);
    expect(findings[0]?.message).toContain('"settings.titleSeparator" is declared as string');
  }, 60_000);

  it("data --db finds no column type to report when the stored columns match the model", async () => {
    const dir = await prepare();
    const dbFile = await seedDb(dir, { titleSeparator: "string", title__en: "string", navigation__en: "json" });
    const report = await runData(dir, dbFile, join(dir, "report.json"));
    expect(report.findings.filter((f) => f.rule === "data/column-type")).toEqual([]);
  }, 60_000);

  it("data --db names every stored rich text that holds markup the next save removes, in a field, a declared type, rows and blocks, those under a body schema of the project included", async () => {
    const dirty = '<p>Tide</p><img src="buoy.png" onerror="alert(1)">';
    const kept = "<p>High <strong>tide</strong></p>";
    const panel = (text: string, slots?: Record<string, unknown>) => ({ id: "p1", type: "panel", props: { text: kept, rows: [{ text }] }, ...(slots === undefined ? {} : { slots }) });
    const dir = await prepare({ richText: true });
    const file = join(dir, "kestrel-rich-text.db");
    const db = createPersistenceSqlite({ file }, { logger: silentLogger });
    try {
      await db.ensureCollection("exhibits", { title: "string", intro__en: "string", intro__de: "string", remark: "json", note: "string", sign: "string", body: "string", panels: "json", notes__en: "json", notes__de: "json" });
      await db.createOne("exhibits", { id: "a", title: dirty, intro__en: kept, intro__de: dirty, remark: { html: dirty }, note: dirty, sign: dirty, body: dirty, panels: [{ text: kept }, { steps: [{ text: dirty }] }], notes__en: [{ remark: { html: dirty } }] });
      await db.createOne("exhibits", { id: "b", intro__en: kept, remark: { html: kept }, note: kept, sign: kept, body: kept, panels: [{ text: kept }] });
      await db.ensureCollection("welcome", { body__en: "json", body__de: "json" });
      await db.createOne("welcome", { id: "welcome", body__en: [panel(dirty)], body__de: [panel(kept), panel(kept, { main: [panel(dirty)] })] });
      await db.ensureCollection("imprint", { body: "json" });
      await db.createOne("imprint", { id: "imprint", body: [{ html: dirty }, panel(dirty)] });
    } finally {
      db.close();
    }
    const report = await runData(dir, file, join(dir, "report.json"));
    expect(report.findings.filter((f) => f.id.endsWith(":not-checked")).map((f) => f.message)).toEqual([]);
    const findings = report.findings.filter((f) => f.rule === "data/unclean-html");
    const places = Object.fromEntries(findings.map((f) => [f.id, [...f.message.matchAll(/(\S+) \((\S+): onerror on <img>\)/g)].map(([, id, place]) => `${id} ${place}`)]));
    expect(places).toEqual({
      "data/unclean-html:exhibits.intro": ["a intro__de"],
      "data/unclean-html:exhibits.remark": ["a remark/html"],
      "data/unclean-html:exhibits.note": ["a note"],
      "data/unclean-html:exhibits.sign": ["a sign"],
      "data/unclean-html:exhibits.body": ["a body"],
      "data/unclean-html:exhibits.panels": ["a panels/1/steps/0/text"],
      "data/unclean-html:exhibits.notes": ["a notes__en/0/remark/html"],
      "data/unclean-html:welcome.body": ["welcome body__en/0/props/rows/0/text", "welcome body__de/1/slots/main/0/props/rows/0/text"],
      "data/unclean-html:imprint.body": ["imprint body/0/html", "imprint body/1/props/rows/0/text"],
    });
  }, 60_000);

  it("data --db counts the empty texts the first start stores as null, in a field and in the texts for search engines", async () => {
    const dir = await prepare();
    const dbFile = await seedDb(dir, { titleSeparator: "string", title__en: "string", description__en: "string" }, { titleSeparator: "", title__en: "Harbour", description__en: "" });
    const db = createPersistenceSqlite({ file: dbFile }, { logger: silentLogger });
    try {
      await db.ensureCollection("pages", { title__en: "string", seo__en: "json" });
      await db.createOne("pages", { id: "p1", title__en: "Quay", seo__en: { title: "", noindex: false } });
    } finally {
      db.close();
    }
    const report = await runData(dir, dbFile, join(dir, "report.json"));
    const findings = report.findings.filter((f) => f.rule === "data/empty-texts");
    expect(findings.map((f) => f.where.path).toSorted()).toEqual(["pages", "settings"]);
    expect(findings.find((f) => f.where.path === "settings")?.message).toContain('"titleSeparator" 1, "description" in "en" 1');
    expect(findings.find((f) => f.where.path === "pages")?.message).toContain('"seo" in "en" inside 1 value(s)');
  }, 60_000);
});
