import { computed, onUnmounted, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { readListEntries, type ListVerb } from '../utils/list-reader'
import { normalizeSearch, searchMatches } from '../utils/list-search'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

const START_DELAY_MS = 250

type Row = Record<string, unknown>

/** How far a list search reaches: `none` without search text, `loading` while the other pages load, `all` when every entry was searched, `page` when only the loaded page was. */
export type ListSearchScope = 'none' | 'loading' | 'all' | 'page'

interface ListSearchOptions {
  collection: ComputedRef<string>
  sort: ComputedRef<string>
  perPage: ComputedRef<number>
  locale: () => string | undefined
  search: Ref<string>
  enabled: () => boolean
  rows: Ref<Row[]>
  total: Ref<number>
  fallbackTitles: Ref<Record<string, string>>
  titleKey?: () => string | undefined
  verb: () => ListVerb
}

/**
 * Searches a collection list by title, primary-locale title and slug. When the list has more entries than one page, every entry is read once with
 * the list's `verb`, sort and locale, and later input filters what has been read. Clearing the search text drops what was read and
 * stops a read in progress, so each new search reads the entries afresh; so do a change of collection, verb, sort or locale and `invalidate()`. When a
 * request fails, the search stays on the loaded page. `rereadQuietly()` reads the entries of a finished search again in the background and
 * swaps the entries once all are there; where `wanted` does not hold then it leaves them and resolves with `false`.
 */
export function useListSearch(opts: ListSearchOptions) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { primary } = useContentLocales()
  const { t } = useT()

  const loaded = shallowRef<Row[]>([])
  const loadedTitles = ref<Record<string, string>>({})
  const status = ref<'idle' | 'loading' | 'done' | 'failed'>('idle')
  const failure = shallowRef<DisplayText>('')
  let reading = new AbortController()
  let timer: ReturnType<typeof setTimeout> | null = null

  const query = computed(() => normalizeSearch(opts.search.value))
  const titleKey = () => opts.titleKey?.() ?? 'title'
  const needsAll = computed(() => query.value !== '' && opts.enabled() && opts.total.value > opts.perPage.value)

  async function readAll(
    verb: ListVerb,
    locale: string | undefined,
    signal: AbortSignal,
    background: boolean,
    onBatch?: (read: readonly Row[]) => void,
  ): Promise<Row[] | null> {
    const read = await readListEntries(
      { api, capabilities },
      {
        collection: opts.collection.value,
        verb,
        sort: opts.sort.value,
        locale: locale || undefined,
        background,
        signal,
        onBatch: (rows) => {
          if (needsAll.value) onBatch?.(rows)
          else invalidate()
        },
      },
    )
    return read?.rows ?? null
  }

  async function readTitles(
    items: readonly Row[],
    locale: string | undefined,
    signal: AbortSignal,
    background: boolean,
  ): Promise<Record<string, string> | null> {
    if (!locale || locale === primary.value || !items.some((row) => row[titleKey()] == null)) return {}
    const named = await readAll('listAll', primary.value, signal, background)
    return (
      named &&
      Object.fromEntries(
        named.flatMap((row) => {
          const name = row[titleKey()]
          return typeof name === 'string' && name ? [[String(row.id), name]] : []
        }),
      )
    )
  }

  function startReading(): AbortSignal {
    reading.abort()
    reading = new AbortController()
    return reading.signal
  }

  async function rereadQuietly(wanted: () => boolean = () => true): Promise<boolean> {
    if (status.value !== 'done') return true
    const signal = startReading()
    const locale = opts.locale()
    try {
      const items = await readAll(opts.verb(), locale, signal, true)
      if (items === null) return true
      const titles = await readTitles(items, locale, signal, true)
      if (titles === null) return true
      if (!wanted()) return false
      loaded.value = items
      loadedTitles.value = titles
    } catch {
      return true
    }
    return true
  }

  async function load(): Promise<void> {
    const signal = startReading()
    const locale = opts.locale()
    status.value = 'loading'
    loaded.value = []
    loadedTitles.value = {}
    try {
      const items = await readAll(opts.verb(), locale, signal, false, (read) => {
        if (read.length > loaded.value.length) loaded.value = [...read]
      })
      if (items === null) return
      const titles = await readTitles(items, locale, signal, false)
      if (titles === null) return
      loaded.value = items
      loadedTitles.value = titles
      status.value = 'done'
    } catch (e) {
      if (signal.aborted) return
      loaded.value = []
      failure.value = apiErrorDisplay(t, e, t('list.searchPageOnly'))
      status.value = 'failed'
    }
  }

  function clearTimer() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function schedule() {
    clearTimer()
    if (!needsAll.value || status.value !== 'idle') return
    timer = setTimeout(() => {
      timer = null
      if (needsAll.value && status.value === 'idle') void load()
    }, START_DELAY_MS)
  }

  function invalidate() {
    reading.abort()
    clearTimer()
    status.value = 'idle'
    loaded.value = []
    loadedTitles.value = {}
    schedule()
  }

  function retry() {
    invalidate()
    clearTimer()
    if (needsAll.value) void load()
  }

  const stopNeeds = watch(needsAll, schedule)
  const stopKey = watch([opts.collection, opts.sort, opts.locale, opts.verb], invalidate)
  const stopQuery = watch(query, (current) => {
    if (current === '') invalidate()
  })
  onUnmounted(() => {
    stopNeeds()
    stopKey()
    stopQuery()
    clearTimer()
    reading.abort()
  })

  const pending = computed(() => needsAll.value && status.value === 'idle')

  const scope = computed<ListSearchScope>(() => {
    if (query.value === '') return 'none'
    if (status.value === 'done') return 'all'
    if (status.value === 'loading' || pending.value) return 'loading'
    if (status.value === 'failed') return 'page'
    return opts.total.value <= opts.perPage.value ? 'all' : 'page'
  })

  const titles = computed(() => ({ ...opts.fallbackTitles.value, ...loadedTitles.value }))

  const pool = computed<Row[]>(() => {
    if (status.value === 'done') return loaded.value
    if (status.value !== 'loading') return opts.rows.value
    const seen = new Set(loaded.value.map((row) => String(row.id)))
    return [...loaded.value, ...opts.rows.value.filter((row) => !seen.has(String(row.id)))]
  })

  const results = computed<Row[]>(() => {
    const q = query.value
    if (q === '') return opts.rows.value
    return pool.value.filter((row) => searchMatches(q, [row[titleKey()] ?? titles.value[String(row.id)], row.slug]))
  })

  const progress = computed(() => ({ done: Math.min(loaded.value.length, opts.total.value), total: opts.total.value }))

  return { results, scope, progress, titles, failure, retry, invalidate, rereadQuietly }
}
