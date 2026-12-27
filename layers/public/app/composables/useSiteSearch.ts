import {
  computed,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  watch,
  type MaybeRef,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue'
import type { NuxtApp } from '#app'
import { isFreshFile, releaseExportedFile, type ExportedFile } from '../utils/exported-file'
import {
  dropIndex,
  holdIndex,
  loadSearchData,
  searchDataAt,
  type HeldIndex,
  type SearchData,
} from '../utils/search-data'
import { withoutRepeatedPages } from '../utils/search-sources'
import {
  normalizeSearchToken,
  runSiteSearch,
  siteSearchHit,
  type SiteSearchBoost,
  type SiteSearchCollection,
  type SiteSearchHit,
  type SiteSearchIndex,
  type SiteSearchMatch,
  type SiteSearchNormalize,
} from '../utils/site-search'
import { syncSearchFragment } from '../utils/sync-search-fragment'
import { useSiteLocale } from './useSite'

export interface SiteSearchOptions {
  /** The locale whose file is searched; the locale of the current page by default. */
  locale?: MaybeRefOrGetter<string>
  /** Hits per page, 10 by default; `showMore()` adds as many again. */
  limit?: number
  /** Characters a query needs before it searches, 2 by default. */
  minLength?: number
  /** Milliseconds after the last change of the query until it searches, 150 by default. */
  debounceMs?: number
  /** Length of an excerpt in characters, 180 by default. */
  excerptLength?: number
  /** Whether a word also matches as the start of a longer one, from 2 characters; on by default. */
  prefix?: boolean
  /** Share of a word's length that may be misspelt, from 4 characters; 0.2 by default, `false` turns it off. */
  fuzzy?: number | false
  /** Whether a word also matches inside a longer one, from 4 characters; on by default. */
  infix?: boolean
  /** Field weights; title 4, headings 2, description 1.5, text 1 by default. */
  boost?: Partial<SiteSearchBoost>
  /** Replaces the form a word is compared in; an empty result drops the word. */
  normalize?: SiteSearchNormalize
  /** Keeps the term in the address as `#<fragment>=…`, so that a link to the page repeats the search; `false`, the default, turns it off. */
  fragment?: string | false
  /** The name of the collection the hits are narrowed to, or a ref that holds it; `null`, the default, is all of them. */
  collection?: MaybeRef<string | null>
}

/** A collection of the search and how many hits it has. */
export interface SiteSearchCollectionCount extends SiteSearchCollection {
  count: number
}

/** `idle`: no search; `unavailable`: the site serves no index file this version reads; `error`: it could not be fetched. */
export type SiteSearchStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

interface Result {
  index: SiteSearchIndex
  collections: readonly SiteSearchCollection[]
  incomplete: boolean
  matches: readonly SiteSearchMatch[]
  distinct: readonly SiteSearchMatch[]
}

interface Memory {
  query: Ref<string>
  revealed: { key: string; count: number }
}

const memories = new WeakMap<NuxtApp, Memory>()

function memoryOf(nuxtApp: NuxtApp): Memory {
  const memory = memories.get(nuxtApp) ?? { query: ref(''), revealed: { key: '', count: 0 } }
  memories.set(nuxtApp, memory)
  return memory
}

/**
 * Searches the index file the static export writes for a locale, in the browser: the file is fetched on the first
 * search or on `warm()`, and the term is sent nowhere. It renders nothing; titles and excerpts come as segments
 * to mark up, never as HTML. All users on a page share `query`, which is kept in memory only. On the server `status`
 * stays `idle`.
 */
export function useSiteSearch(options: SiteSearchOptions = {}) {
  const {
    limit = 10,
    minLength = 2,
    debounceMs = 150,
    excerptLength = 180,
    prefix = true,
    fuzzy = 0.2,
    infix = true,
    normalize = normalizeSearchToken,
  } = options
  const matching = {
    prefix,
    fuzzy,
    infix,
    boost: { title: 4, headings: 2, description: 1.5, text: 1, ...options.boost },
  }

  const status = ref<SiteSearchStatus>('idle')
  const searched = ref('')
  const collection = ref(options.collection ?? null)
  const result = shallowRef<Result | null>(null)
  const shown = ref(limit)

  const siteLocale = useSiteLocale()
  const locale = computed(() => toValue(options.locale) || siteLocale.value || 'und')
  const baseURL = useRuntimeConfig().app.baseURL
  const url = computed(() => `${baseURL.replace(/\/?$/, '/')}_search/${encodeURIComponent(locale.value)}.json`)
  const nuxtApp = useNuxtApp()
  const memory = memoryOf(nuxtApp)
  const query = memory.query

  const user = Symbol('site-search')
  let source: ExportedFile<SearchData> | undefined
  let failed = false
  let run = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let holding: SearchData | undefined
  let disposed = false

  const searchable = (): boolean => query.value.trim().length >= minLength && /[\p{L}\p{N}]/u.test(query.value)
  const resultKey = (): string => `${url.value}\n${collection.value ?? ''}\n${searched.value}`

  const matchesIn = (name: string): SiteSearchMatch[] =>
    (result.value?.matches ?? []).filter(({ entry }) => entry.collection?.name === name)
  const matches = computed(() =>
    collection.value === null ? (result.value?.distinct ?? []) : matchesIn(collection.value),
  )
  const hits = computed<SiteSearchHit[]>(() => {
    const index = result.value?.index
    return index ? matches.value.slice(0, shown.value).map((match) => siteSearchHit(index, match, excerptLength)) : []
  })
  const collections = computed<SiteSearchCollectionCount[]>(() =>
    (result.value?.collections ?? []).map(({ name, label }) => ({ name, label, count: matchesIn(name).length })),
  )

  function settle(next: SiteSearchStatus): void {
    status.value = next
    result.value = null
    searched.value = ''
  }

  function startOfList(): void {
    shown.value = memory.revealed.key === resultKey() ? Math.max(limit, memory.revealed.count) : limit
  }

  const load = (file: ExportedFile<SearchData>, target: string): Promise<void> =>
    loadSearchData(file, target, user, nuxtApp, baseURL)

  function hold(data: SearchData): HeldIndex {
    if (holding && holding !== data) dropIndex(holding, normalize, user)
    holding = data
    return holdIndex(data, locale.value, normalize, user)
  }

  async function show(data: SearchData | null, current: number): Promise<void> {
    if (data === null) return settle('unavailable')
    const held = hold(data)
    if (!held.ready) {
      if (status.value !== 'ready') settle('loading')
      const built = await held.built.then(
        () => true,
        () => false,
      )
      if (current !== run) return
      if (source && source.data !== data) return show(source.data ?? null, current)
      if (!built) {
        failed = true
        return settle('error')
      }
    }
    const index = held.ready!
    const found = runSiteSearch(index, query.value, matching)
    result.value = {
      index,
      collections: data.collections,
      incomplete: data.incomplete,
      matches: found,
      distinct: withoutRepeatedPages(index, found),
    }
    searched.value = query.value
    startOfList()
    status.value = 'ready'
  }

  function use(next: string): ExportedFile<SearchData> {
    const found = searchDataAt(nuxtApp, next)
    if (source && source !== found) releaseExportedFile(source, user)
    source = found
    return found
  }

  async function revalidate(wanted: ExportedFile<SearchData>, target: string, current: number): Promise<void> {
    const before = wanted.data
    await load(wanted, target).catch(() => {})
    if (current === run && wanted.data !== before) await show(wanted.data ?? null, current)
  }

  async function search(again = false): Promise<void> {
    clearTimeout(timer)
    const current = ++run
    if (!searchable()) {
      failed = false
      return settle('idle')
    }
    if (failed) return settle('error')
    const target = url.value
    const wanted = use(target)
    if (again || (!isFreshFile(wanted) && !wanted.data)) {
      settle('loading')
      try {
        await load(wanted, target)
      } catch {
        if (current !== run) return
        failed = true
        return settle('error')
      }
      if (current !== run) return
    } else if (!isFreshFile(wanted)) {
      void revalidate(wanted, target, current)
    }
    await show(wanted.data ?? null, current)
  }

  if (import.meta.client) {
    watch(query, () => {
      clearTimeout(timer)
      if (searchable()) timer = setTimeout(() => void search(), debounceMs)
      else void search()
    })
    watch(url, () => {
      failed = false
      void search()
    })
    watch(collection, startOfList, { flush: 'sync' })
    if (options.fragment) syncSearchFragment(query, options.fragment, debounceMs)
    void search()
  }

  onScopeDispose(() => {
    disposed = true
    run++
    clearTimeout(timer)
    if (source) releaseExportedFile(source, user)
    if (holding) dropIndex(holding, normalize, user)
  })

  return {
    query,
    status,
    /** The number of hits, those not shown yet included; of the chosen collection while there is one. */
    total: computed(() => matches.value.length),
    /** The number of hits while no collection is chosen. A page that only repeats an entry it lists is none of them, but a hit of its own collection. */
    totalOfAll: computed(() => result.value?.distinct.length ?? 0),
    hits,
    /** The collections the search index names, each with its number of hits; empty while there is no search, or none are named. */
    collections,
    /** The name of the collection `hits` and `total` are narrowed to, `null` for all; set it to choose. */
    collection,
    /** The query `hits` and `total` answer, which lags behind `query` until it is searched. */
    searched,
    /** Whether no page holds every word, so that `hits` lists the pages that hold some. */
    partial: computed(() => (result.value?.matches[0]?.missing ?? 0) > 0),
    /** Whether entries of a collection without pages could not be loaded, so that `hits` may lack some; `retry()` loads them again. */
    incomplete: computed(() => result.value?.incomplete ?? false),
    /** Whether `query` holds something, but too little to search. */
    tooShort: computed(() => query.value.trim() !== '' && !searchable()),
    /** Shows the next `limit` hits. */
    showMore(): void {
      shown.value += limit
      memory.revealed = { key: resultKey(), count: shown.value }
    },
    /** Searches the current query without waiting for the debounce. */
    submit(): void {
      if (import.meta.client) void search()
    },
    /** Fetches the file and builds its index ahead of the first search, for example when the search field gets focus. */
    warm(): void {
      if (!import.meta.client) return
      const target = url.value
      const wanted = use(target)
      const prepare = (): void => {
        if (wanted.data && !disposed) void hold(wanted.data).built.catch(() => {})
      }
      if (isFreshFile(wanted)) prepare()
      else load(wanted, target).then(prepare, () => {})
    },
    /** Loads what is missing after `error` or while `incomplete`, and searches again. */
    retry(): void {
      failed = false
      void search(result.value?.incomplete)
    },
    clear(): void {
      query.value = ''
    },
  }
}
