import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRef, type MaybeRefOrGetter, type Ref } from 'vue'
import type { NuxtApp } from '#app'
import { exportedFileAt, isFreshFile, jsonObject, loadExportedFile, releaseExportedFile, type ExportedFile } from '../utils/exported-file'
import { loadSearchEngine, type SearchEngine } from '../utils/search-engine'
import {
  createSiteSearchIndex,
  normalizeSearchToken,
  parseSiteSearchFile,
  runSiteSearch,
  siteSearchHit,
  type SiteSearchBoost,
  type SiteSearchCollection,
  type SiteSearchFile,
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

interface HeldIndex {
  built: Promise<SiteSearchIndex>
  ready?: SiteSearchIndex
  users: Set<symbol>
}

interface Loaded {
  raw: string
  file: SiteSearchFile
  Engine: SearchEngine
  indexes: Map<SiteSearchNormalize, HeldIndex>
}

interface Result {
  index: SiteSearchIndex
  collections: readonly SiteSearchCollection[]
  matches: readonly SiteSearchMatch[]
}

interface Memory {
  query: Ref<string>
  revealed: { key: string, count: number }
}

const files = new WeakMap<NuxtApp, Map<string, ExportedFile<Loaded>>>()
const memories = new WeakMap<NuxtApp, Memory>()

function memoryOf(nuxtApp: NuxtApp): Memory {
  const memory = memories.get(nuxtApp) ?? { query: ref(''), revealed: { key: '', count: 0 } }
  memories.set(nuxtApp, memory)
  return memory
}

function sourceOf(nuxtApp: NuxtApp, url: string): ExportedFile<Loaded> {
  const byUrl = files.get(nuxtApp) ?? new Map<string, ExportedFile<Loaded>>()
  files.set(nuxtApp, byUrl)
  return exportedFileAt(byUrl, url)
}

function load(source: ExportedFile<Loaded>, url: string, user: symbol): Promise<void> {
  const loading = loadSearchEngine()
  loading.catch(() => {})
  return loadExportedFile(source, url, user, async (raw, known) => {
    if (known?.raw === raw) return known
    const file = parseSiteSearchFile(jsonObject(raw))
    return file && { raw, file, Engine: await loading, indexes: new Map<SiteSearchNormalize, HeldIndex>() }
  })
}

function holdIndex(data: Loaded, locale: string, normalize: SiteSearchNormalize, user: symbol): HeldIndex {
  let held = data.indexes.get(normalize)
  if (!held) {
    const built = createSiteSearchIndex(data.Engine, data.file.entries, locale, normalize)
    const fresh: HeldIndex = { built, users: new Set() }
    built.then((index) => { fresh.ready = index }, () => data.indexes.delete(normalize))
    data.indexes.set(normalize, fresh)
    held = fresh
  }
  held.users.add(user)
  return held
}

function dropIndex(data: Loaded, normalize: SiteSearchNormalize, user: symbol): void {
  const held = data.indexes.get(normalize)
  if (held?.users.delete(user) && held.users.size === 0 && normalize !== normalizeSearchToken) data.indexes.delete(normalize)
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
  const matching = { prefix, fuzzy, infix, boost: { title: 4, headings: 2, description: 1.5, text: 1, ...options.boost } }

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
  let source: ExportedFile<Loaded> | undefined
  let failed = false
  let run = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let holding: Loaded | undefined
  let disposed = false

  const searchable = (): boolean => query.value.trim().length >= minLength && /[\p{L}\p{N}]/u.test(query.value)
  const resultKey = (): string => `${url.value}\n${collection.value ?? ''}\n${searched.value}`

  const matches = computed(() => {
    const all = result.value?.matches ?? []
    return collection.value === null ? all : all.filter(({ entry }) => entry.collection?.name === collection.value)
  })
  const hits = computed<SiteSearchHit[]>(() => {
    const index = result.value?.index
    return index ? matches.value.slice(0, shown.value).map((match) => siteSearchHit(index, match, excerptLength)) : []
  })
  const collections = computed<SiteSearchCollectionCount[]>(() => (result.value?.collections ?? []).map(({ name, label }) => ({
    name,
    label,
    count: result.value?.matches.filter(({ entry }) => entry.collection?.name === name).length ?? 0,
  })))

  function settle(next: SiteSearchStatus): void {
    status.value = next
    result.value = null
    searched.value = ''
  }

  function startOfList(): void {
    shown.value = memory.revealed.key === resultKey() ? Math.max(limit, memory.revealed.count) : limit
  }

  function hold(data: Loaded): HeldIndex {
    if (holding && holding !== data) dropIndex(holding, normalize, user)
    holding = data
    return holdIndex(data, locale.value, normalize, user)
  }

  async function show(data: Loaded | null, current: number): Promise<void> {
    if (data === null) return settle('unavailable')
    const held = hold(data)
    if (!held.ready) {
      if (status.value !== 'ready') settle('loading')
      const built = await held.built.then(() => true, () => false)
      if (current !== run) return
      if (source && source.data !== data) return show(source.data ?? null, current)
      if (!built) {
        failed = true
        return settle('error')
      }
    }
    const index = held.ready!
    result.value = { index, collections: data.file.collections, matches: runSiteSearch(index, query.value, matching) }
    searched.value = query.value
    startOfList()
    status.value = 'ready'
  }

  function use(next: string): ExportedFile<Loaded> {
    const found = sourceOf(nuxtApp, next)
    if (source && source !== found) releaseExportedFile(source, user)
    source = found
    return found
  }

  async function revalidate(wanted: ExportedFile<Loaded>, target: string, current: number): Promise<void> {
    const before = wanted.data
    await load(wanted, target, user).catch(() => {})
    if (current === run && wanted.data !== before) await show(wanted.data ?? null, current)
  }

  async function search(): Promise<void> {
    clearTimeout(timer)
    const current = ++run
    if (!searchable()) {
      failed = false
      return settle('idle')
    }
    if (failed) return settle('error')
    const target = url.value
    const wanted = use(target)
    if (!isFreshFile(wanted) && !wanted.data) {
      settle('loading')
      try {
        await load(wanted, target, user)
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
    /** The number of hits whatever collection is chosen. */
    totalOfAll: computed(() => result.value?.matches.length ?? 0),
    hits,
    /** The collections the search index names, each with its number of hits; empty while there is no search, or none are named. */
    collections,
    /** The name of the collection `hits` and `total` are narrowed to, `null` for all; set it to choose. */
    collection,
    /** The query `hits` and `total` answer, which lags behind `query` until it is searched. */
    searched,
    /** Whether no page holds every word, so that `hits` lists the pages that hold some. */
    partial: computed(() => (result.value?.matches[0]?.missing ?? 0) > 0),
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
      else load(wanted, target, user).then(prepare, () => {})
    },
    /** Searches again after `error`. */
    retry(): void {
      failed = false
      void search()
    },
    clear(): void {
      query.value = ''
    },
  }
}
