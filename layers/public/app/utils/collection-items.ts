import {
  DATA_FORMAT_VERSION,
  type DataFile,
  type DataItem,
  type DataValue,
} from '@michaelthielemann/kestrel-delivery-static/data-format'
import { boundaryCast } from '#kestrel-core/app/utils/cast'

function isItem(value: unknown): value is DataItem {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/** A parsed data file, or `null` when it is not one of the version this reader knows. */
export function parseDataFile(value: Record<string, unknown> | null): DataFile | null {
  if (value === null || value.version !== DATA_FORMAT_VERSION || !Array.isArray(value.items)) return null
  const { total, files, revision } = value
  if (!isCount(total) || !isCount(files) || typeof revision !== 'string') return null
  return { ...boundaryCast<DataFile>(value, 'json'), items: value.items.filter(isItem) }
}

/** The first entries of a collection, in the order of its data files. */
export interface CollectionEntries {
  items: readonly DataItem[]
  /** Whether `items` holds every entry of the collection. */
  complete: boolean
  /** The number of entries of the collection. */
  total: number
}

/** What {@link readEntries} found. */
export interface ReadEntries extends CollectionEntries {
  /** Changes with the entries of the collection. */
  revision: string
}

/** Reads one part of a collection, counted from 1; `renew` asks for it again although it is held. */
export type ReadPart = (part: number, renew: boolean) => Promise<DataFile | null>

/**
 * Reads as many parts of a collection as hold its first `count` entries, or `null` when it has no data file. Parts of
 * two exports do not belong together, so it starts over once when it meets both. `again` asks for parts that are held too.
 */
export async function readEntries(read: ReadPart, count: number, again = false): Promise<ReadEntries | null> {
  for (const renew of [again, true]) {
    const first = await read(1, renew)
    if (first === null) return null
    const wanted = Math.min(Math.max(1, first.files), Math.max(1, Math.ceil(count / Math.max(1, first.items.length))))
    const rest = await Promise.all(Array.from({ length: wanted - 1 }, (_, index) => read(index + 2, renew)))
    const parts = [first, ...rest].filter((part): part is DataFile => part?.revision === first.revision)
    if (parts.length === wanted)
      return {
        items: parts.flatMap((part) => part.items),
        complete: wanted >= first.files,
        total: first.total,
        revision: first.revision,
      }
  }
  throw new Error('the data files of the collection changed twice while they were read')
}

const BLOCK_TAG =
  /^<\/?(?:address|blockquote|br|dd|div|dl|dt|figcaption|figure|h[1-6]|hr|li|ol|p|pre|table|td|th|tr|ul)\b/i
const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function decoded(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,6}));/gi,
    (entity, decimal?: string, hex?: string, name?: string) => {
      if (name !== undefined) return ENTITIES[name.toLowerCase()] ?? entity
      const code = decimal === undefined ? Number.parseInt(hex ?? '', 16) : Number(decimal)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
    },
  )
}

/** The text of a rich text value without its markup; paragraphs, list items and line breaks are parted by a space. */
export function richtextToText(html: string): string {
  let text = ''
  let at = 0
  for (;;) {
    const open = html.indexOf('<', at)
    if (open < 0) break
    text += html.slice(at, open)
    const close = html.indexOf('>', open)
    if (close < 0) return decoded(text).replace(/\s+/g, ' ').trim()
    if (BLOCK_TAG.test(html.slice(open, open + 16))) text += ' '
    at = close + 1
  }
  return decoded(text + html.slice(at))
    .replace(/\s+/g, ' ')
    .trim()
}

const isRichtext = (value: string): boolean => /^\s*<[a-z][a-z\d]*[\s/>]/i.test(value) && value.trimEnd().endsWith('>')

function memberAt(item: DataItem, names: readonly string[]): DataValue | undefined {
  return names.reduce<DataValue | undefined>(
    (holder, name) =>
      typeof holder === 'object' && holder !== null && !Array.isArray(holder) ? holder[name] : undefined,
    item,
  )
}

/** The text at a path of an entry as the data file has it, such as `name` or `department.name`; `''` for anything but text. */
export function valueAt(item: DataItem, path: string): string {
  const value = memberAt(item, path.split('.'))
  return typeof value === 'string' ? value : ''
}

/** The language of the text at a path of an entry when it stands in for a missing translation. */
export function languageAt(item: DataItem, path: string): string | undefined {
  const names = path.split('.')
  const language = memberAt(item, [...names.slice(0, -1), '_lang', ...names.slice(-1)])
  return typeof language === 'string' ? language : undefined
}

/** `valueAt` with rich text without its markup. */
export function textAt(item: DataItem, path: string): string {
  const value = valueAt(item, path)
  return isRichtext(value) ? richtextToText(value) : value
}

function collatorOf(locale: string): Intl.Collator {
  try {
    return new Intl.Collator(locale.replaceAll('_', '-'))
  } catch {
    return new Intl.Collator('und')
  }
}

/** Compares two entries by a field, `-field` for descending, the way the data files are ordered: text by the rules of the language, entries without a value last. */
export function orderByField(field: string, locale: string): (a: DataItem, b: DataItem) => number {
  const { compare } = collatorOf(locale)
  const descending = field.startsWith('-')
  const name = descending ? field.slice(1) : field
  const isEmpty = (value: DataValue | undefined): boolean => value === undefined || value === null || value === ''
  const rank = (a: DataValue | undefined, b: DataValue | undefined): number =>
    typeof a === 'string' && typeof b === 'string' ? compare(a, b) : Number(a) - Number(b)
  return (a, b) => {
    const [left, right] = [a[name], b[name]]
    if (isEmpty(left) || isEmpty(right)) return Number(isEmpty(left)) - Number(isEmpty(right))
    return descending ? rank(right, left) : rank(left, right)
  }
}
