import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { AdminCollection, SerializedField } from '#kestrel-admin/types/kestrel'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { recordTitle } from './record-title'

export function referrerKey(ref: ReferenceTo): string {
  return `${ref.type}/${ref.id}`
}

/** The singular name of a collection in `lang`, else its plural name, else its technical name spelled out. */
export function collectionLabel(collection: Pick<AdminCollection, 'name' | 'label'> | undefined, type: string, lang: string): string {
  return resolveLocalized(collection?.label?.singular, lang) ?? resolveLocalized(collection?.label?.plural, lang) ?? humanizeFieldName(collection?.name ?? type)
}

/** What an editor reads for a record: the collection's name for a single document or a record not loaded, else its title, else `untitled`; never its id. */
export function referrerLabel(
  ref: ReferenceTo,
  doc: Record<string, unknown> | null | undefined,
  fields: Record<string, SerializedField> | undefined,
  collection: { single: boolean, label: string, untitled: string },
): string {
  if (collection.single || !doc) return collection.label
  const title = doc && fields ? recordTitle(fields, doc) : ''
  return title || collection.untitled
}

export function referrerPath(ref: ReferenceTo): string {
  return `/admin/${ref.type}/${ref.id}`
}

/** Where a record is edited: the collection's own page for a single document, else the record's page. */
export function referrerHref(ref: ReferenceTo, collections: readonly Pick<AdminCollection, 'name' | 'mode'>[], query = ''): string {
  const single = collections.find((c) => c.name === ref.type)?.mode === 'single'
  return `${single ? `/admin/${ref.type}` : referrerPath(ref)}${query}`
}

const TECHNICAL_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{12,})$/i

/** Whether `value` is a generated id such as a UUID, which an editor does not read. */
export function isTechnicalId(value: string): boolean {
  return TECHNICAL_ID.test(value)
}
