import type { TransferReportItem } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { fileInLibrary } from './library'
import { referrerHref } from './referrer-label'

/** What the account of the page may open. */
export interface OpenableEntries {
  users: boolean
  media: boolean
  collection: (name: string) => boolean
}

/** Where in the admin an entry of an export is changed, which is one this site stores; undefined for one the account may not open. */
export function exportedEntryLink(
  { area, collection, locale, sourceId }: TransferReportItem,
  can: OpenableEntries,
  collections: readonly Pick<AdminCollection, 'name' | 'mode'>[],
): string | undefined {
  if (sourceId === null) return undefined
  if (area === 'users') return can.users ? `/admin/system?tab=users&account=${encodeURIComponent(sourceId)}` : undefined
  if (area === 'media' || area === 'framing') return can.media ? fileInLibrary(sourceId) : undefined
  if (area !== 'content' || collection === null || !can.collection(collection)) return undefined
  return referrerHref(
    { type: collection, id: sourceId, fields: [] },
    collections,
    locale === null ? '' : `?locale=${locale}`,
  )
}
