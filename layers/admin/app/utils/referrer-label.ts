import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { AdminCollection, SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { MOUNTS_FIELD } from '#kestrel-core/mount-path'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { recordTitle } from './record-title'
import { SEO_LABELS } from './value-parts'

/** A stored record, with the content language its title is read in; without one the title is that of the main language. */
export interface RecordRef extends ReferenceTo {
  locale?: string
}

export function referrerKey(ref: RecordRef): string {
  return ref.locale === undefined ? `${ref.type}/${ref.id}` : `${ref.type}/${ref.id}/${ref.locale}`
}

/** The singular name of a collection in `lang`, else its plural name, else its technical name spelled out. */
export function collectionLabel(
  collection: Pick<AdminCollection, 'name' | 'label'> | undefined,
  type: string,
  lang: string,
): string {
  return (
    resolveLocalized(collection?.label?.singular, lang) ??
    resolveLocalized(collection?.label?.plural, lang) ??
    humanizeFieldName(collection?.name ?? type)
  )
}

/** The plural name of a collection in `lang`, else its singular name, else its technical name spelled out. */
export function collectionTypeLabel(
  collection: Pick<AdminCollection, 'name' | 'label'> | undefined,
  type: string,
  lang: string,
): string {
  return (
    resolveLocalized(collection?.label?.plural, lang) ??
    resolveLocalized(collection?.label?.singular, lang) ??
    humanizeFieldName(collection?.name ?? type)
  )
}

/** What an editor reads for a record: the collection's name for a single document or a record not loaded, else its title, else `untitled`; never its id. */
export function referrerLabel(
  ref: ReferenceTo,
  doc: Record<string, unknown> | null | undefined,
  fields: Record<string, SerializedField> | undefined,
  collection: { single: boolean; label: string; untitled: string },
): string {
  if (collection.single || !doc) return collection.label
  const title = doc && fields ? recordTitle(fields, doc) : ''
  return title || collection.untitled
}

/** Whether a field of the settings holds the mount of a collection. */
export function isMountField(field: string): boolean {
  return field === MOUNTS_FIELD || field.startsWith(`${MOUNTS_FIELD}.`)
}

/** Whether a reference includes the mount of a collection under a page, kept in the settings. */
export function isMountReferrer(ref: ReferenceTo): boolean {
  return ref.type === 'settings' && ref.fields.some(isMountField)
}

/** Whether a reference is nothing but the mount of a collection. */
export function isMountOnlyReferrer(ref: ReferenceTo): boolean {
  return ref.type === 'settings' && ref.fields.length > 0 && ref.fields.every(isMountField)
}

export function referrerPath(ref: ReferenceTo): string {
  return `/admin/${ref.type}/${ref.id}`
}

/** Where a record is edited: the collection's own page for a single document, else the record's page. */
export function referrerHref(
  ref: ReferenceTo,
  collections: readonly Pick<AdminCollection, 'name' | 'mode'>[],
  query = '',
): string {
  const single = collections.find((c) => c.name === ref.type)?.mode === 'single'
  return `${single ? `/admin/${ref.type}` : referrerPath(ref)}${query}`
}

/**
 * The locale a link to a referrer opens: `current` when the referrer uses the target there, else its first locale
 * among the `configured` content locales; none when it lists none of them, so the editor opens in its own default.
 */
export function referrerLocale(
  ref: ReferenceTo,
  current: string | undefined,
  configured: readonly string[],
): string | undefined {
  const locales = (ref.locales ?? []).filter((l) => configured.includes(l))
  return current !== undefined && locales.includes(current) ? current : locales[0]
}

/** The locales of a referrer as an editor reads them, `DE, EN`; empty when the use holds in every locale. */
export function referrerLocalesLabel(ref: ReferenceTo): string {
  return (ref.locales ?? []).map((l) => l.toUpperCase()).join(', ')
}

const TECHNICAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Whether `value` is a generated id in the form of a UUID, which an editor does not read. */
export function isTechnicalId(value: string): boolean {
  return TECHNICAL_ID.test(value)
}

/** What `fieldPathLabel` reads a path against. */
export interface FieldPathContext {
  /** The fields of the collection of the record the path belongs to. */
  fields: Record<string, SerializedField> | undefined
  /** The record itself, when it could be loaded; it tells which block sits at a position. */
  doc: Record<string, unknown> | null | undefined
  blocks: Readonly<Record<string, SerializedBlock>>
  lang: string
  t: (key: string) => string
  /** What a field the collection does not have reads as. */
  fallback: string
}

function segmentsOf(path: string): string[] {
  return path.split(/[.[\]]+/).filter((segment) => segment !== '')
}

const isPosition = (segment: string): boolean => /^\d+$/.test(segment)
const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined

function nestedFields(field: SerializedField | undefined): Record<string, SerializedField> | undefined {
  const inner = asRecord(asRecord(field?.options)?.fields)
  return inner === undefined ? undefined : boundaryCast<Record<string, SerializedField>>(inner, 'json')
}

/**
 * The name an editor reads for the field of a record that a path such as `body`, `body[2].text` or `seo.title`
 * points at, segment by segment: the label of the top-level field, then for a list of blocks the label of the block at
 * that position and of its field, for a repeater the label of its inner field, for the SEO field its catalog names,
 * each joined by `›`. A segment no definition knows reads spelled out, and a field the collection does not have reads
 * as `fallback`, never as its key.
 */
export function fieldPathLabel(path: string, context: FieldPathContext): string {
  const [head, ...rest] = segmentsOf(path)
  const field = head === undefined ? undefined : context.fields?.[head]
  if (head === undefined || field === undefined) return context.fallback
  const parts = [
    resolveLocalized(field.label, context.lang) ??
      (head === 'seo' ? context.t('seo.sectionLabel') : humanizeFieldName(head)),
  ]
  let value: unknown = context.doc?.[head]
  let block: SerializedBlock | undefined
  let inner: Record<string, SerializedField> | undefined = nestedFields(field)
  for (const segment of rest) {
    if (isPosition(segment)) {
      const item = Array.isArray(value) ? asRecord(value[Number(segment)]) : undefined
      value = item
      const type = typeof item?.type === 'string' ? item.type : undefined
      block = type === undefined ? undefined : context.blocks[type]
      if (block !== undefined) parts.push(resolveLocalized(block.label, context.lang) ?? humanizeFieldName(block.name))
      continue
    }
    if (block !== undefined && segment === 'props') continue
    const sub = block?.fields[segment] ?? inner?.[segment]
    const seoKey = head === 'seo' ? SEO_LABELS[segment] : undefined
    parts.push(
      resolveLocalized(sub?.label, context.lang) ??
        (seoKey === undefined ? humanizeFieldName(segment) : context.t(seoKey)),
    )
    value = asRecord(value)?.[segment] ?? asRecord(asRecord(value)?.props)?.[segment]
    inner = nestedFields(sub)
    if (sub !== undefined) block = undefined
  }
  return parts.join(' › ')
}
