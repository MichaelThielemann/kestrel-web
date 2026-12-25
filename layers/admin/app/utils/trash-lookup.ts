import type { CollectionTrashItem, CollectionTrashPage } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { DEFAULT_PER_PAGE } from '#kestrel-admin/utils/kestrel'

const PAGES = 20

/**
 * The rows of a collection's trash behind `ids`, by the id asked for: that of the row itself, or that of the document a
 * row holds. Reads at most 20 pages, newest first; an id that is not found is absent.
 */
export async function findInTrash({ api, capabilities }: Pick<ActionDeps, 'api' | 'capabilities'>, collection: string, ids: ReadonlySet<string>): Promise<ReadonlyMap<string, CollectionTrashItem>> {
  const found = new Map<string, CollectionTrashItem>()
  if (!capabilities.hasVerb(collection, 'trash')) return found
  const limit = capabilities.verbMaxLimit(collection, 'trash') ?? DEFAULT_PER_PAGE
  for (let page = 0, offset = 0; page < PAGES && found.size < ids.size; page += 1) {
    const { items, total } = await api<CollectionTrashPage>(capabilities.verbRoute(collection, 'trash'), { query: { limit, offset }, background: true })
    for (const item of items) {
      for (const id of item.kind === 'document' ? [item.id, item.documentId] : [item.id]) if (ids.has(id)) found.set(id, item)
    }
    offset += items.length
    if (items.length === 0 || offset >= total) break
  }
  return found
}
