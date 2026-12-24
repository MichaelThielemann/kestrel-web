import { computed, onUnmounted, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import type { ListPage } from '#kestrel-admin/types/api'
import { normalizeSearch, searchMatches } from '../utils/list-search'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

const BATCH = 100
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
}

/**
 * Searches a collection list by title, primary-locale title and slug. When the list has more entries than one page, every page is read once in
 * batches of 100 with the list's sort and locale, and later input filters what has been read. Clearing the search text drops what was read and
 * stops a read in progress, so each new search reads the pages afresh; so do a change of collection, sort or locale and `invalidate()`. When a
 * batch fails, the search stays on the loaded page.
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
  let run = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  const query = computed(() => normalizeSearch(opts.search.value))
  const needsAll = computed(() => query.value !== '' && opts.enabled() && opts.total.value > opts.perPage.value)

  async function readAll(locale: string | undefined, mine: number, onBatch: (items: Row[]) => void): Promise<boolean> {
    const route = capabilities.verbRoute(opts.collection.value, 'listAll')
    for (let offset = 0; ;) {
      const page = await api<ListPage<Row>>(route, { query: { limit: BATCH, offset, sort: opts.sort.value, ...(locale ? { locale } : {}) } })
      if (mine !== run) return false
      if (!needsAll.value) {
        invalidate()
        return false
      }
      onBatch(page.items)
      offset += page.items.length
      if (page.items.length === 0 || offset >= page.total) return true
    }
  }

  async function load(): Promise<void> {
    const mine = ++run
    const locale = opts.locale()
    status.value = 'loading'
    loaded.value = []
    loadedTitles.value = {}
    try {
      const items: Row[] = []
      const complete = await readAll(locale, mine, (batch) => {
        items.push(...batch)
        loaded.value = [...items]
      })
      if (!complete) return
      if (locale && locale !== primary.value && items.some((row) => row.title == null)) {
        const titles: Record<string, string> = {}
        const done = await readAll(primary.value, mine, (batch) => {
          for (const row of batch) if (typeof row.title === 'string' && row.title) titles[String(row.id)] = row.title
        })
        if (!done) return
        loadedTitles.value = titles
      }
      status.value = 'done'
    } catch (e) {
      if (mine !== run) return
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
    run++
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
  const stopKey = watch([opts.collection, opts.sort, opts.locale], invalidate)
  const stopQuery = watch(query, (current) => {
    if (current === '') invalidate()
  })
  onUnmounted(() => {
    stopNeeds()
    stopKey()
    stopQuery()
    clearTimer()
    run++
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
    const key = opts.titleKey?.()
    const own = key === undefined || key === 'title' ? undefined : key
    return pool.value.filter((row) => searchMatches(q, [row.title ?? titles.value[String(row.id)], row.slug, own === undefined ? undefined : row[own]]))
  })

  const progress = computed(() => ({ done: Math.min(loaded.value.length, opts.total.value), total: opts.total.value }))

  return { results, scope, progress, titles, failure, retry, invalidate }
}
