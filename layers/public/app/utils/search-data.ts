import { dataFileReader } from './data-files'
import { exportedFileAt, jsonObject, loadExportedFile, type ExportedFile } from './exported-file'
import { loadSearchEngine, type SearchEngine } from './search-engine'
import { readSources, searchSourcesOf, sourceEntries } from './search-sources'
import {
  createSiteSearchIndex,
  normalizeSearchToken,
  parseSiteSearchFile,
  type SiteSearchCollection,
  type SiteSearchEntry,
  type SiteSearchIndex,
  type SiteSearchNormalize,
} from './site-search'

/** An index over the entries of a search, shared by the uses with the same `normalize`. */
export interface HeldIndex {
  built: Promise<SiteSearchIndex>
  ready?: SiteSearchIndex
  users: Set<symbol>
}

/** What a search in one language looks through: the pages of the index file and the entries of the data files it names. */
export interface SearchData {
  raw: string
  revisions: string
  collections: readonly SiteSearchCollection[]
  entries: readonly SiteSearchEntry[]
  /** Whether a data file is missing or could not be loaded, so that its entries are not found. */
  incomplete: boolean
  Engine: SearchEngine
  indexes: Map<SiteSearchNormalize, HeldIndex>
}

const files = new WeakMap<object, Map<string, ExportedFile<SearchData>>>()

/** The search data of `app` at the address of an index file, shared by all searches of the tab. */
export function searchDataAt(app: object, url: string): ExportedFile<SearchData> {
  const byUrl = files.get(app) ?? new Map<string, ExportedFile<SearchData>>()
  files.set(app, byUrl)
  return exportedFileAt(byUrl, url)
}

/** Loads the index file at `url`, then the data files it names, and MiniSearch beside them. */
export function loadSearchData(
  file: ExportedFile<SearchData>,
  url: string,
  user: symbol,
  app: object,
  baseURL: string,
): Promise<void> {
  const loading = loadSearchEngine()
  loading.catch(() => {})
  return loadExportedFile(file, url, user, async (raw, known, signal) => {
    const value = jsonObject(raw)
    const parsed = parseSiteSearchFile(value)
    if (parsed === null) return null
    const reader = dataFileReader(app, baseURL)
    signal.addEventListener('abort', reader.release, { once: true })
    const again = known?.incomplete === true && 'missing'
    const locale = typeof value?.locale === 'string' ? value.locale : ''
    const { lists, revisions, incomplete } = await readSources(
      searchSourcesOf(value, parsed.collections),
      locale,
      (path, renew) => reader.read(path, renew || again),
    )
    if (known?.raw === raw && (known.revisions === revisions || (incomplete && !known.incomplete))) return known
    return {
      raw,
      revisions,
      incomplete,
      collections: parsed.collections,
      entries: [...parsed.entries, ...lists.flatMap(({ from, items }) => sourceEntries(from, items, parsed.entries))],
      Engine: await loading,
      indexes: new Map<SiteSearchNormalize, HeldIndex>(),
    }
  })
}

/** The index over `data` for one way of comparing words, built with its first user. */
export function holdIndex(data: SearchData, locale: string, normalize: SiteSearchNormalize, user: symbol): HeldIndex {
  let held = data.indexes.get(normalize)
  if (!held) {
    const built = createSiteSearchIndex(data.Engine, data.entries, locale, normalize)
    const fresh: HeldIndex = { built, users: new Set() }
    built.then(
      (index) => {
        fresh.ready = index
      },
      () => data.indexes.delete(normalize),
    )
    data.indexes.set(normalize, fresh)
    held = fresh
  }
  held.users.add(user)
  return held
}

/** Takes `user` off an index, which goes with its last user unless it compares words the usual way. */
export function dropIndex(data: SearchData, normalize: SiteSearchNormalize, user: symbol): void {
  const held = data.indexes.get(normalize)
  if (held?.users.delete(user) && held.users.size === 0 && normalize !== normalizeSearchToken)
    data.indexes.delete(normalize)
}
