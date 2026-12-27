import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DATA_DIR } from './env.ts'

function changeOne(id: string, statement: string, value: string): void {
  const db = new DatabaseSync(join(DATA_DIR, 'kestrel.db'), { timeout: 5000 })
  try {
    const changed = db.prepare(statement).run(value, id).changes
    if (changed !== 1) throw new Error(`expected one entry of ${id}, found ${String(changed)}`)
  } finally {
    db.close()
  }
}

const store = (id: string, column: 'slug__de' | 'body__de', value: string): void =>
  changeOne(id, `UPDATE "pages" SET "${column}" = ? WHERE "id" = ?`, value)

/** Stores `slug` as the German address of the page `id` past the server's checks, as an older version could have. */
export function storeAddress(id: string, slug: string): void {
  store(id, 'slug__de', slug)
}

/** Stores `blocks` as the German blocks of the page `id` past the server's checks, as an older version could have. */
export function storeBlocks(id: string, blocks: readonly Record<string, unknown>[]): void {
  store(id, 'body__de', JSON.stringify(blocks))
}

/** Adds `fields` to what the trash holds of the deleted page `id`, or of its one `translation`, as if it had been deleted while the site still had these fields and values. */
export function storeTrashed(
  id: string,
  fields: Record<string, unknown>,
  kind: 'document' | 'translation' = 'document',
): void {
  changeOne(
    id,
    `UPDATE "content_trash" SET "fields" = json_patch("fields", ?) WHERE "documentId" = ? AND "kind" = '${kind}'`,
    JSON.stringify(fields),
  )
}
