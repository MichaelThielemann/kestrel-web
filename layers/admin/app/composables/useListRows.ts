

import type { DisplayText } from '../utils/display-text'
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { ListPage } from '#kestrel-admin/types/api'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

interface ListRowsOptions {
  collection: ComputedRef<string>
  sort: ComputedRef<string>
  page: ComputedRef<number>
  perPage: ComputedRef<number>
  locale: () => string | undefined
  titleKey?: () => string | undefined

  clampPage: (page: number) => void

  copiesOnly?: Ref<boolean>

  onLoaded?: () => void
}

export function useListRows(opts: ListRowsOptions): {
  rows: Ref<Record<string, unknown>[]>
  total: Ref<number>
  fallbackTitles: Ref<Record<string, string>>
  error: Ref<DisplayText | null>
  totalPages: ComputedRef<number>
  fetchRows: () => Promise<void>
} {
  const { t } = useT()
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { primary } = useContentLocales()
  const rows = ref<Record<string, unknown>[]>([])
  const total = ref(0)

  const fallbackTitles = ref<Record<string, string>>({})

  const error = ref<DisplayText | null>(null)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / opts.perPage.value)))

  let seq = 0

  function query(locale: string | undefined, offset: number) {
    return { limit: opts.perPage.value, offset, sort: opts.sort.value, ...(locale ? { locale } : {}) }
  }

  async function loadFallbackTitles(items: Record<string, unknown>[], locale: string | undefined, offset: number, mine: number) {
    fallbackTitles.value = {}
    if (!locale || locale === primary.value) return
    const key = opts.titleKey?.() ?? 'title'
    if (!items.some((r) => r[key] == null)) return
    try {
      const res = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(opts.collection.value, 'listAll'), {
        query: query(primary.value, offset),
      })
      if (mine !== seq) return
      const map: Record<string, string> = {}
      for (const r of res.items) {
        const name = r[key]
        if (typeof name === 'string' && name) map[String(r.id)] = name
      }
      fallbackTitles.value = map
    } catch {
      fallbackTitles.value = {}
    }
  }

  async function fetchRows() {
    const mine = ++seq
    const locale = opts.locale()
    const offset = (opts.page.value - 1) * opts.perPage.value
    try {
      const verb = opts.copiesOnly?.value === true && capabilities.hasVerb(opts.collection.value, 'listWorkingCopies') ? 'listWorkingCopies' : 'listAll'
      const res = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(opts.collection.value, verb), { query: query(locale, offset) })
      if (mine !== seq) return
      rows.value = res.items
      total.value = res.total
      error.value = null

      if (res.items.length === 0 && res.total > 0 && opts.page.value > 1) {
        opts.clampPage(Math.max(1, Math.ceil(res.total / opts.perPage.value)))
      }
      opts.onLoaded?.()
      await loadFallbackTitles(res.items, locale, offset, mine)
    } catch (e) {
      if (mine !== seq) return
      error.value = apiErrorDisplay(t, e, t('list.loadError'))
    }
  }

  if (opts.copiesOnly) {
    watch(opts.copiesOnly, () => {
      if (opts.page.value === 1) void fetchRows()
      else opts.clampPage(1)
    })
  }

  return { rows, total, fallbackTitles, error, totalPages, fetchRows }
}
