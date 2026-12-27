import { dataFilePath, type DataFile, type DataItem } from '@michaelthielemann/kestrel-delivery-static/data-format'
import {
  searchTargetsOf,
  searchValueOf,
  type SearchField,
  type SearchSource,
} from '@michaelthielemann/kestrel-delivery-static/search-format'
import { boundaryCast } from '#kestrel-core/app/utils/cast'
import { languageAt, readEntries, richtextToText } from './collection-items'
import {
  entriesWith,
  isSitePath,
  type SiteSearchCollection,
  type SiteSearchEntry,
  type SiteSearchIndex,
  type SiteSearchMatch,
} from './site-search'

/** A collection without pages whose entries the site search finds. */
export interface CollectionSource {
  collection: SiteSearchCollection
  source: SearchSource
}

/** The entries of the sources of a search. */
export interface SourceItems {
  lists: { from: CollectionSource; items: readonly DataItem[] }[]
  /** The revisions of the data files: two readings with the same ones hold the same entries. */
  revisions: string
  /** Whether a data file is missing or could not be loaded. */
  incomplete: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isField = (value: unknown): boolean =>
  isRecord(value) && typeof value.path === 'string' && typeof value.kind === 'string'

function isSource(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.data === 'string' &&
    isSitePath(value.data) &&
    Array.isArray(value.text) &&
    value.text.every(isField) &&
    (value.title === undefined || isField(value.title))
  )
}

/** The sources a parsed search index file names, for the collections read from it. */
export function searchSourcesOf(
  value: Record<string, unknown> | null,
  collections: readonly SiteSearchCollection[],
): CollectionSource[] {
  const listed: unknown[] = Array.isArray(value?.collections) ? value.collections : []
  return listed.flatMap((entry) => {
    if (!isRecord(entry) || !isSource(entry.source)) return []
    const collection = collections.find(({ name }) => name === entry.name)
    return collection ? [{ collection, source: boundaryCast<SearchSource>(entry.source, 'json') }] : []
  })
}

function textOf(item: DataItem, field: SearchField): string {
  const value = searchValueOf(item, field) ?? ''
  return field.kind === 'richtext' ? richtextToText(value) : value
}

/**
 * The entries of a source as the search finds them. One without a title, or whose page is not among `pages`, is left
 * out. Where the delivered page has the element of one entry, every address names the element of its entry: a list that
 * carries only its first entries shows the others on request.
 */
export function sourceEntries(
  { collection, source }: CollectionSource,
  items: readonly DataItem[],
  pages: readonly { url: string }[],
): SiteSearchEntry[] {
  const anchored = source.anchored?.length ? items.map(({ id }) => id) : []
  const target = searchTargetsOf({ ...source, anchored }, pages)
  return items.flatMap((item) => {
    const url = target(item)
    const title = source.title ? textOf(item, source.title) : collection.label
    if (url === null || title === '') return []
    const texts = source.text
      .map((field) => ({ text: textOf(item, field), lang: languageAt(item, field.path) }))
      .filter(({ text }) => text !== '')
    const own = source.title && languageAt(item, source.title.path)
    const shared = texts.every(({ lang }) => lang === texts[0]?.lang) ? texts[0]?.lang : undefined
    const lang = { ...(own && { title: own }), ...(shared && { text: shared }) }
    return [
      {
        key: `${collection.name}/${item.id}`,
        url,
        title,
        description: '',
        headings: [],
        text: texts.map(({ text }) => text).join(' · '),
        collection,
        ...(own || shared ? { lang } : {}),
      },
    ]
  })
}

/** Loads the entries of the sources at the same time. One that fails is left out and makes the result `incomplete`. */
export async function readSources(
  sources: readonly CollectionSource[],
  locale: string,
  read: (path: string, renew: boolean) => Promise<DataFile | null>,
): Promise<SourceItems> {
  const found = await Promise.all(
    sources.map(async (from) => {
      try {
        const part = (number: number): string =>
          number === 1 ? from.source.data : dataFilePath(from.collection.name, locale, number)
        return await readEntries((number, renew) => read(part(number), renew), Number.POSITIVE_INFINITY)
      } catch {
        return null
      }
    }),
  )
  return {
    lists: sources.flatMap((from, index) => (found[index] ? [{ from, items: found[index].items }] : [])),
    revisions: found.map((entries) => entries?.revision ?? '').join(' '),
    incomplete: found.includes(null),
  }
}

const pageOf = (entry: SiteSearchEntry): string => entry.url.split('#')[0] ?? ''

/**
 * Leaves out a page that only repeats entries it lists: it was found neither by its title nor by its description, one
 * entry that leads to it holds every word of the query it was found by, and each term found on it stands in such an
 * entry, so that a word of its own keeps it.
 */
export function withoutRepeatedPages(index: SiteSearchIndex, matches: readonly SiteSearchMatch[]): SiteSearchMatch[] {
  const listed = new Map<string, SiteSearchMatch[]>()
  for (const match of matches) {
    if (match.entry.key === undefined) continue
    const found = listed.get(pageOf(match.entry))
    if (found) found.push(match)
    else listed.set(pageOf(match.entry), [match])
  }
  const pagesByTerm = new Map<string, ReadonlySet<string>>()
  const pagesListing = (term: string): ReadonlySet<string> => {
    const pages =
      pagesByTerm.get(term) ??
      new Set(
        entriesWith(index, term)
          .filter(({ key }) => key !== undefined)
          .map(pageOf),
      )
    pagesByTerm.set(term, pages)
    return pages
  }
  const repeated = ({ entry, words, terms }: SiteSearchMatch): boolean =>
    (listed.get(entry.url) ?? []).some((other) => [...words].every((word) => other.words.has(word))) &&
    [...terms].every((term) => pagesListing(term).has(entry.url))
  return matches.filter((match) => match.entry.key !== undefined || match.named || !repeated(match))
}
