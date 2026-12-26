import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATA_DIR } from "./env.ts";

/** Stores `slug` as the German address of the page `id` past the server's checks, as an older version could have. */
export function storeAddress(id: string, slug: string): void {
  const db = new DatabaseSync(join(DATA_DIR, "kestrel.db"), { timeout: 5000 });
  try {
    const changed = db.prepare('UPDATE "pages" SET "slug__de" = ? WHERE "id" = ?').run(slug, id).changes;
    if (changed !== 1) throw new Error(`expected one page ${id}, found ${String(changed)}`);
  } finally {
    db.close();
  }
}
