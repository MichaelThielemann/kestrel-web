import { dataFilePath, type DataFile, type DataItem } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { searchTargetsOf, searchValueOf, type SearchField, type SearchSource } from '@michaelthielemann/kestrel-delivery-static/search-format'
import { boundaryCast } from '#kestrel-core/app/utils/cast'
import { readEntries, richtextToText } from './collection-items'
import { isSitePath, type SiteSearchCollection, type SiteSearchEntry, type SiteSearchMatch } from './site-search'

/** A collection without pages whose entries the site search finds. */
export interface CollectionSource {
  collection: SiteSearchCollection
  source: SearchSource
}

/** The entries of the sources of a search. */
export interface SourceItems {
  lists: { from: CollectionSource, items: readonly DataItem[] }[]
  /** The revisions of the data files: two readings with the same ones hold the same entries. */
  revisions: string
  /** Whether a data file is missing or could not be loaded. */
  incomplete: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isField = (value: unknown): boolean => isRecord(value) && typeof value.path === 'string' && typeof value.kind === 'string'

function isSource(value: unknown): boolean {
  return isRecord(value) && typeof value.data === 'string' && isSitePath(value.data)
    && Array.isArray(value.text) && value.text.every(isField) && (value.title === undefined || isField(value.title))
}

/** The sources a parsed search index file names, for the collections read from it. */
export function searchSourcesOf(value: Record<string, unknown> | null, collections: readonly SiteSearchCollection[]): CollectionSource[] {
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
export function sourceEntries({ collection, source }: CollectionSource, items: readonly DataItem[], pages: readonly { url: string }[]): SiteSearchEntry[] {
  const anchored = source.anchored?.length ? items.map(({ id }) => id) : []
  const target = searchTargetsOf({ ...source, anchored }, pages)
  return items.flatMap((item) => {
    const url = target(item)
    const title = source.title ? textOf(item, source.title) : collection.label
    if (url === null || title === '') return []
    const text = source.text.map((field) => textOf(item, field)).filter((part) => part !== '').join(' · ')
    return [{ key: `${collection.name}/${item.id}`, url, title, description: '', headings: [], text, collection }]
  })
}

/** Loads the entries of the sources at the same time. One that fails is left out and makes the result `incomplete`. */
export async function readSources(sources: readonly CollectionSource[], locale: string, read: (path: string, renew: boolean) => Promise<DataFile | null>): Promise<SourceItems> {
  const found = await Promise.all(sources.map(async (from) => {
    try {
      const part = (number: number): string => (number === 1 ? from.source.data : dataFilePath(from.collection.name, locale, number))
      return await readEntries((number, renew) => read(part(number), renew), Number.POSITIVE_INFINITY)
    } catch {
      return null
    }
  }))
  return {
    lists: sources.flatMap((from, index) => (found[index] ? [{ from, items: found[index].items }] : [])),
    revisions: found.map((entries) => entries?.revision ?? '').join(' '),
    incomplete: found.includes(null),
  }
}

/**
 * Leaves out a page that only repeats entries it lists: it was found neither by its title nor by its description, and an
 * entry that leads to it holds every word it was found by.
 */
export function withoutRepeatedPages(matches: readonly SiteSearchMatch[]): SiteSearchMatch[] {
  const listed = new Map<string, SiteSearchMatch[]>()
  for (const match of matches) {
    if (match.entry.key === undefined) continue
    const page = match.entry.url.split('#')[0] ?? ''
    const found = listed.get(page)
    if (found) found.push(match)
    else listed.set(page, [match])
  }
  const repeated = ({ entry, words }: SiteSearchMatch): boolean => (listed.get(entry.url) ?? []).some((other) => [...words].every((word) => other.words.has(word)))
  return matches.filter((match) => match.entry.key !== undefined || match.named || !repeated(match))
}
