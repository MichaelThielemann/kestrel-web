import type { CollectionTrashItem, MediaTrashItem } from '#kestrel-admin/types/api'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from './capabilities'
import { readPages } from './list-reader'
import type { RecordRef } from './referrer-label'
import { readReferrers } from './references'
import type { TrashLeft } from './trash-more'

/** How many rows of a trash are looked at. */
export const SCANNED = 1000

/** An entry a restore brought back: the id of its row in the trash and the document it stands for. */
export interface RestoredEntry {
  id: string
  documentId: string
}

/** A language of a restored document that the trash holds as a removal of its own, with its row there. */
export type TrashedBeside = TrashLeft['translations'][number] & { item: CollectionTrashItem }

/** A file in the trash that restored documents use. */
export interface TrashedFile {
  id: string
  item: MediaTrashItem
  uses: RecordRef[]
}

/** What the footer of a job's result offers to restore. */
export interface RestoreOffer {
  busy: boolean
  run: () => void
}

/** What was found in a trash; `partial` where it holds more rows than were looked at. */
export interface TrashFound<T> {
  found: T[]
  partial: boolean
}

const nothing = <T>(): TrashFound<T> => ({ found: [], partial: false })

/** The languages the trash of `collection` holds of the documents that are keys of `documents`, each `of` the value there; nothing where this account has no trash of it. Rejects where the trash cannot be read. */
export async function trashedBeside(
  api: ApiClient,
  capabilities: CapabilityResolver,
  collection: string,
  documents: ReadonlyMap<string, string>,
): Promise<TrashFound<TrashedBeside>> {
  if (documents.size === 0 || !capabilities.hasVerb(collection, 'trash')) return nothing()
  const read = await readPages<CollectionTrashItem>(api, {
    route: capabilities.verbRoute(collection, 'trash'),
    maxLimit: capabilities.verbMaxLimit(collection, 'trash'),
    query: {},
    most: SCANNED,
  })
  const rows = read?.rows ?? []
  const found = rows.flatMap((item) => {
    const of = documents.get(item.documentId)
    return item.kind !== 'translation' || item.locale === null || of === undefined
      ? []
      : [{ id: item.id, locale: item.locale, expiresAt: item.expiresAt, of, item }]
  })
  return { found, partial: rows.length < (read?.total ?? 0) }
}

/** The files in the media trash that any of the documents of `collection` uses; nothing where this account cannot see files or their uses. Rejects where they cannot be read. */
export async function trashedFilesUsed(
  api: ApiClient,
  capabilities: CapabilityResolver,
  collection: string,
  documents: ReadonlySet<string>,
): Promise<TrashFound<TrashedFile>> {
  if (documents.size === 0 || !capabilities.has('listMediaTrash') || !capabilities.has('mediaReferrersMany'))
    return nothing()
  const read = await readPages<MediaTrashItem>(api, {
    route: capabilities.route('listMediaTrash'),
    maxLimit: capabilities.maxLimit('listMediaTrash'),
    query: {},
    most: SCANNED,
  })
  const files = read?.rows ?? []
  const partial = files.length < (read?.total ?? 0)
  if (files.length === 0) return { found: [], partial }
  const uses = await readReferrers(
    api,
    capabilities.route('mediaReferrersMany'),
    files.map(({ id }) => id),
  )
  const found = files.flatMap((item) => {
    const users = (uses.get(item.id)?.refs ?? []).filter((ref) => ref.type === collection && documents.has(ref.id))
    return users.length === 0 ? [] : [{ id: item.id, item, uses: users }]
  })
  return { found, partial }
}
