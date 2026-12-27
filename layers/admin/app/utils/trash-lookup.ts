import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { DEFAULT_PER_PAGE } from '#kestrel-admin/utils/kestrel'
import { readPages } from './list-reader'

const PAGES = 20

/**
 * The rows of a collection's trash behind `ids`, by the id asked for: that of the row itself, or that of the document a
 * row holds. Reads at most 20 pages, newest first; an id that is not found is absent.
 */
export async function findInTrash(
  { api, capabilities }: Pick<ActionDeps, 'api' | 'capabilities'>,
  collection: string,
  ids: ReadonlySet<string>,
): Promise<ReadonlyMap<string, CollectionTrashItem>> {
  const found = new Map<string, CollectionTrashItem>()
  if (!capabilities.hasVerb(collection, 'trash')) return found
  const maxLimit = capabilities.verbMaxLimit(collection, 'trash')
  const idsOf = (item: CollectionTrashItem) => (item.kind === 'document' ? [item.id, item.documentId] : [item.id])
  const read = await readPages<CollectionTrashItem>(api, {
    route: capabilities.verbRoute(collection, 'trash'),
    maxLimit,
    query: {},
    background: true,
    most: PAGES * (maxLimit ?? DEFAULT_PER_PAGE),
    enough: (items) => new Set(items.flatMap(idsOf).filter((id) => ids.has(id))).size === ids.size,
  })
  for (const item of read?.rows ?? []) {
    for (const id of idsOf(item)) if (ids.has(id)) found.set(id, item)
  }
  return found
}
