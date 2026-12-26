import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "./env.ts";

function store(id: string, column: "slug__de" | "body__de", value: string): void {
  const db = new DatabaseSync(join(DATA_DIR, "kestrel.db"), { timeout: 5000 });
  try {
    const changed = db.prepare(`UPDATE "pages" SET "${column}" = ? WHERE "id" = ?`).run(value, id).changes;
    if (changed !== 1) throw new Error(`expected one page ${id}, found ${String(changed)}`);
  } finally {
    db.close();
  }
}

/** Stores `slug` as the German address of the page `id` past the server's checks, as an older version could have. */
export function storeAddress(id: string, slug: string): void {
  store(id, "slug__de", slug);
}

/** Stores `blocks` as the German blocks of the page `id` past the server's checks, as an older version could have. */
export function storeBlocks(id: string, blocks: readonly Record<string, unknown>[]): void {
  store(id, "body__de", JSON.stringify(blocks));
}
