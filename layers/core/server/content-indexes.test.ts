import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bootPlaygroundPreset, type BootedPreset } from "./__fixtures__/boot-preset";

const SCHEMA = fileURLToPath(new URL("../pipelines/__fixtures__/pages.body.json", import.meta.url));

function indexNames(file: string, table: string): string[] {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const rows = db.prepare(`PRAGMA index_list(${table})`).all();
    return rows.flatMap((row) => (typeof row.name === "string" ? [row.name] : []));
  } finally {
    db.close();
  }
}

describe("the indexes a collection of the content model declares", () => {
  let appRoot: string;
  let preset: BootedPreset | undefined;

  beforeEach(() => {
    appRoot = mkdtempSync(join(tmpdir(), "kestrel-web-content-indexes-"));
    process.env.KESTREL_APP_ROOT = appRoot;
    process.env.KESTREL_BLOCK_SCHEMA = SCHEMA;
  });

  afterEach(async () => {
    await preset?.kestrel.stop();
    preset = undefined;
    delete process.env.KESTREL_APP_ROOT;
    delete process.env.KESTREL_BLOCK_SCHEMA;
    rmSync(appRoot, { recursive: true, force: true });
  });

  it("are built on the table of the collection at the start, one per locale of a localized field, and none without a declaration", async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { indexes: { pages: [["slug"], ["accent", "updatedAt"]] } });
    const declared = indexNames(join(appRoot, "kestrel.db"), "pages").filter((name) => name.startsWith("pages_idx_"));
    expect(declared).toHaveLength(3);
    expect(indexNames(join(appRoot, "kestrel.db"), "blog").filter((name) => name.includes("_idx_"))).toEqual([]);
  }, 60_000);

  it("leaves a collection without a declaration with no index of its own", async () => {
    preset = await bootPlaygroundPreset(appRoot);
    expect(indexNames(join(appRoot, "kestrel.db"), "pages").filter((name) => name.includes("_idx_"))).toEqual([]);
  }, 60_000);
});
