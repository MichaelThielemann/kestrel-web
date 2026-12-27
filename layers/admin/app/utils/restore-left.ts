import type { CollectionTrashItem, MediaTrashItem } from '#kestrel-admin/types/api'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from './capabilities'
import { readPages } from './list-reader'
import type { RecordRef } from './referrer-label'
import { readReferrers } from './references'
import type { TrashLeft } from './trash-more'

const SCANNED = 1000

/** An entry a restore brought back: the id of its row in the trash and the document it stands for. */
export interface RestoredEntry { id: string, documentId: string }

/** A language of a restored document that the trash holds as a removal of its own, with its row there. */
export type TrashedBeside = TrashLeft['translations'][number] & { item: CollectionTrashItem }

/** A file in the trash that restored documents use. */
export interface TrashedFile { id: string, item: MediaTrashItem, uses: RecordRef[] }

/** The languages the trash of `collection` holds of the documents that are keys of `documents`, each `of` the value there; nothing where the trash cannot be read. */
export async function trashedBeside(api: ApiClient, capabilities: CapabilityResolver, collection: string, documents: ReadonlyMap<string, string>): Promise<TrashedBeside[]> {
  if (documents.size === 0 || !capabilities.hasVerb(collection, 'trash')) return []
  const read = await readPages<CollectionTrashItem>(api, { route: capabilities.verbRoute(collection, 'trash'), maxLimit: capabilities.verbMaxLimit(collection, 'trash'), query: {}, most: SCANNED }).catch(() => null)
  return (read?.rows ?? []).flatMap((item) => {
    const of = documents.get(item.documentId)
    return item.kind !== 'translation' || item.locale === null || of === undefined ? [] : [{ id: item.id, locale: item.locale, expiresAt: item.expiresAt, of, item }]
  })
}

/** The files in the media trash that any of the documents of `collection` uses; nothing where the files or their uses cannot be read. */
export async function trashedFilesUsed(api: ApiClient, capabilities: CapabilityResolver, collection: string, documents: ReadonlySet<string>): Promise<TrashedFile[]> {
  if (documents.size === 0 || !capabilities.has('listMediaTrash') || !capabilities.has('mediaReferrersMany')) return []
  try {
    const read = await readPages<MediaTrashItem>(api, { route: capabilities.route('listMediaTrash'), maxLimit: capabilities.maxLimit('listMediaTrash'), query: {}, most: SCANNED })
    const files = read?.rows ?? []
    if (files.length === 0) return []
    const uses = await readReferrers(api, capabilities.route('mediaReferrersMany'), files.map(({ id }) => id))
    return files.flatMap((item) => {
      const users = (uses.get(item.id)?.refs ?? []).filter((ref) => ref.type === collection && documents.has(ref.id))
      return users.length === 0 ? [] : [{ id: item.id, item, uses: users }]
    })
  } catch {
    return []
  }
}
