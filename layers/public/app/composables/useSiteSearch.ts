import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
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
}

/** `idle`: no search; `unavailable`: the site serves no index file this version reads; `error`: it could not be fetched. */
export type SiteSearchStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

const REVALIDATE_AFTER_MS = 5 * 60_000

interface Loaded {
  raw: string
  entries: SiteSearchEntry[]
  Engine: typeof import('minisearch').default
  indexes: Map<SiteSearchNormalize, SiteSearchIndex>
}

interface Source {
  data: Loaded | null | undefined
  checkedAt: number
  pending?: { promise: Promise<void>, controller: AbortController, users: Set<symbol> }
}

const sources = new WeakMap<NuxtApp, Map<string, Source>>()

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

async function fetchData(url: string, known: Loaded | null | undefined, signal: AbortSignal): Promise<Loaded | null> {
  const [response, Engine] = await Promise.all([fetch(url, { signal, cache: 'no-cache' }), loadEngine()])
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`search index: HTTP ${response.status}`)
  const raw = await response.text()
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
  const promise = fetchData(url, source.data, controller.signal)
    .then((data) => {
      source.data = data
      source.checkedAt = Date.now()
    })
    .catch((error: unknown) => {
      if (!source.data || controller.signal.aborted) throw error
      source.checkedAt = Date.now()
    })
    .finally(() => {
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

function indexOf(data: Loaded, locale: string, normalize: SiteSearchNormalize): SiteSearchIndex {
  const index = data.indexes.get(normalize) ?? createSiteSearchIndex(data.Engine, data.entries, locale, normalize)
  data.indexes.set(normalize, index)
  return index
}

/**
 * Searches the index file the static export writes for a locale, in the browser: the file is fetched on the first
 * search or on `warm()`, and the term never leaves the page. It renders nothing; titles and excerpts come as segments
 * to mark up, never as HTML. All users on a page share `query`. On the server `status` stays `idle`.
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

  const query = useState('kestrel:site-search', () => '')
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

  const user = Symbol('site-search')
  let source: Source | undefined
  let index: SiteSearchIndex | undefined
  let matches: SiteSearchMatch[] = []
  const revealed = useState('kestrel:site-search-shown', () => ({ key: '', count: 0 }))
  let shown = limit
  let failed = false
  let run = 0
  let timer: ReturnType<typeof setTimeout> | undefined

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

  function apply(data: Loaded | null): void {
    if (data === null) return settle('unavailable')
    index = indexOf(data, locale.value, normalize)
    matches = runSiteSearch(index, query.value, matching)
    total.value = matches.length
    searched.value = query.value
    partial.value = (matches[0]?.missing ?? 0) > 0
    shown = revealed.value.key === resultKey() ? Math.max(limit, revealed.value.count) : limit
    renderHits()
    status.value = 'ready'
  }

  function use(next: string): Source {
    const found = sourceOf(nuxtApp, next)
    if (source && source !== found) release(source, user)
    source = found
    return found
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
    if (!isFresh(wanted)) {
      if (!wanted.data) settle('loading')
      try {
        await load(wanted, target, user)
      } catch {
        if (current !== run) return
        failed = true
        return settle('error')
      }
      if (current !== run) return
    }
    apply(wanted.data ?? null)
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
    void search()
  }

  onScopeDispose(() => {
    run++
    clearTimeout(timer)
    if (source) release(source, user)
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
      revealed.value = { key: `${url.value}\n${searched.value}`, count: shown }
      renderHits()
    },
    /** Searches the current query without waiting for the debounce. */
    submit(): void {
      if (import.meta.client) void search()
    },
    /** Fetches the file ahead of the first search, for example when the search field gets focus. */
    warm(): void {
      if (!import.meta.client) return
      const target = url.value
      const wanted = use(target)
      if (!isFresh(wanted)) load(wanted, target, user).catch(() => {})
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
