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

/**
 * The name an editor reads for the field of a record a path such as `body`, `body[2].text` or `seo.title` points at:
 * the label of the top-level field, then the spelled-out names of the segments below it without their positions, in
 * order, joined by `›`. A field the collection does not have reads as `fallback`, never as its key.
 */
export function fieldPathLabel(path: string, fields: Record<string, SerializedField> | undefined, lang: string, fallback: string): string {
  const [head, ...rest] = path.split(/[.[\]]+/).filter((segment) => segment !== '')
  const field = head === undefined ? undefined : fields?.[head]
  if (head === undefined || field === undefined) return fallback
  const top = resolveLocalized(field.label, lang) ?? humanizeFieldName(head)
  return [top, ...rest.filter((segment) => !/^\d+$/.test(segment)).map(humanizeFieldName)].join(' › ')
}
