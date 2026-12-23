import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'
import type { NuxtApp } from '#app'
import {
  createSiteSearchIndex,
  normalizeSearchToken,
  parseSiteSearchFile,
  runSiteSearch,
  siteSearchHit,
  type SiteSearchBoost,
  type SiteSearchEntry,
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
}

/** `idle`: no search; `unavailable`: the site serves no index file this version reads; `error`: it could not be fetched. */
export type SiteSearchStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

const REVALIDATE_AFTER_MS = 5 * 60_000
const STALL_LIMIT_MS = 30_000

interface HeldIndex {
  built: Promise<SiteSearchIndex>
  ready?: SiteSearchIndex
  users: Set<symbol>
}

interface Loaded {
  raw: string
  entries: SiteSearchEntry[]
  Engine: typeof import('minisearch').default
  indexes: Map<SiteSearchNormalize, HeldIndex>
}

interface Source {
  data: Loaded | null | undefined
  checkedAt: number
  pending?: { promise: Promise<void>, controller: AbortController, users: Set<symbol> }
}

interface Memory {
  query: Ref<string>
  revealed: { key: string, count: number }
}

const sources = new WeakMap<NuxtApp, Map<string, Source>>()
const memories = new WeakMap<NuxtApp, Memory>()

function memoryOf(nuxtApp: NuxtApp): Memory {
  const memory = memories.get(nuxtApp) ?? { query: ref(''), revealed: { key: '', count: 0 } }
  memories.set(nuxtApp, memory)
  return memory
}

function sourceOf(nuxtApp: NuxtApp, url: string): Source {
  const byUrl = sources.get(nuxtApp) ?? new Map<string, Source>()
  sources.set(nuxtApp, byUrl)
  const source = byUrl.get(url) ?? { data: undefined, checkedAt: 0 }
  byUrl.set(url, source)
  return source
}

async function loadEngine(): Promise<typeof import('minisearch').default> {
  if (!import.meta.client) throw new Error('the search index is built in the browser only')
  return (await import('minisearch')).default
}

const isFresh = (source: Source): boolean => source.data !== undefined && Date.now() - source.checkedAt < REVALIDATE_AFTER_MS

async function readText(response: Response, progress: () => void): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return response.text()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    progress()
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    text += decoder.decode(value, { stream: true })
  }
}

async function fetchData(url: string, known: Loaded | null | undefined, signal: AbortSignal, progress: () => void): Promise<Loaded | null> {
  const [response, Engine] = await Promise.all([fetch(url, { signal, cache: 'no-cache' }), loadEngine()])
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`search index: HTTP ${response.status}`)
  const raw = await readText(response, progress)
  if (known?.raw === raw) return known
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const entries = parseSiteSearchFile(parsed)
  return entries && { raw, entries, Engine, indexes: new Map() }
}

function load(source: Source, url: string, user: symbol): Promise<void> {
  if (source.pending) {
    source.pending.users.add(user)
    return source.pending.promise
  }
  const controller = new AbortController()
  let expired = false
  let limit: ReturnType<typeof setTimeout> | undefined
  const progress = (): void => {
    clearTimeout(limit)
    limit = setTimeout(() => {
      expired = true
      controller.abort(new Error('search index: no progress'))
    }, STALL_LIMIT_MS)
  }
  progress()
  const promise = fetchData(url, source.data, controller.signal, progress)
    .then((data) => {
      source.data = data
      source.checkedAt = Date.now()
    })
    .catch((error: unknown) => {
      if (!source.data || (controller.signal.aborted && !expired)) throw error
      source.checkedAt = Date.now()
    })
    .finally(() => {
      clearTimeout(limit)
      if (source.pending?.controller === controller) source.pending = undefined
    })
  source.pending = { promise, controller, users: new Set([user]) }
  return promise
}

function release(source: Source, user: symbol): void {
  const pending = source.pending
  if (!pending?.users.delete(user) || pending.users.size > 0) return
  source.pending = undefined
  pending.controller.abort()
}

function holdIndex(data: Loaded, locale: string, normalize: SiteSearchNormalize, user: symbol): HeldIndex {
  let held = data.indexes.get(normalize)
  if (!held) {
    const built = createSiteSearchIndex(data.Engine, data.entries, locale, normalize)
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
  const total = ref(0)
  const searched = ref('')
  const partial = ref(false)
  const hits = shallowRef<SiteSearchHit[]>([])

  const siteLocale = useSiteLocale()
  const locale = computed(() => toValue(options.locale) || siteLocale.value || 'und')
  const baseURL = useRuntimeConfig().app.baseURL
  const url = computed(() => `${baseURL.replace(/\/?$/, '/')}_search/${encodeURIComponent(locale.value)}.json`)
  const nuxtApp = useNuxtApp()
  const memory = memoryOf(nuxtApp)
  const query = memory.query

  const user = Symbol('site-search')
  let source: Source | undefined
  let index: SiteSearchIndex | undefined
  let matches: SiteSearchMatch[] = []
  let shown = limit
  let failed = false
  let run = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let holding: Loaded | undefined
  let disposed = false

  const searchable = (): boolean => query.value.trim().length >= minLength && /[\p{L}\p{N}]/u.test(query.value)
  const resultKey = (): string => `${url.value}\n${query.value}`

  function settle(next: SiteSearchStatus): void {
    status.value = next
    matches = []
    hits.value = []
    total.value = 0
    searched.value = ''
    partial.value = false
  }

  function renderHits(): void {
    hits.value = index ? matches.slice(0, shown).map((match) => siteSearchHit(index!, match, excerptLength)) : []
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
    index = held.ready!
    matches = runSiteSearch(index, query.value, matching)
    total.value = matches.length
    searched.value = query.value
    partial.value = (matches[0]?.missing ?? 0) > 0
    shown = memory.revealed.key === resultKey() ? Math.max(limit, memory.revealed.count) : limit
    renderHits()
    status.value = 'ready'
  }

  function use(next: string): Source {
    const found = sourceOf(nuxtApp, next)
    if (source && source !== found) release(source, user)
    source = found
    return found
  }

  async function revalidate(wanted: Source, target: string, current: number): Promise<void> {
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
    if (!isFresh(wanted) && !wanted.data) {
      settle('loading')
      try {
        await load(wanted, target, user)
      } catch {
        if (current !== run) return
        failed = true
        return settle('error')
      }
      if (current !== run) return
    } else if (!isFresh(wanted)) {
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
    if (options.fragment) syncSearchFragment(query, options.fragment, debounceMs)
    void search()
  }

  onScopeDispose(() => {
    disposed = true
    run++
    clearTimeout(timer)
    if (source) release(source, user)
    if (holding) dropIndex(holding, normalize, user)
  })

  return {
    query,
    status,
    total,
    hits,
    /** The query `hits` and `total` answer, which lags behind `query` until it is searched. */
    searched,
    /** Whether no page holds every word, so that `hits` lists the pages that hold some. */
    partial,
    /** Whether `query` holds something, but too little to search. */
    tooShort: computed(() => query.value.trim() !== '' && !searchable()),
    /** Shows the next `limit` hits. */
    showMore(): void {
      shown += limit
      memory.revealed = { key: `${url.value}\n${searched.value}`, count: shown }
      renderHits()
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
      if (isFresh(wanted)) prepare()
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
