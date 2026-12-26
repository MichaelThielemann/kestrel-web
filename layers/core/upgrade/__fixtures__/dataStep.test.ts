import { readFileSync, writeFileSync } from "node:fs";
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

async function prepare(options: { underscore?: boolean } = {}): Promise<string> {
  const dir = materializeFixture("site-3.0");
  if (options.underscore === true) renameToUnderscore(dir);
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
});
