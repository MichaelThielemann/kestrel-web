import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'
import { toggleSort, isValidSort } from '../utils/list-query'
import { sortableKeys, type ListedCollection } from '../utils/list-columns'
import { clampPerPage, DEFAULT_PER_PAGE, rememberedPerPage } from '#kestrel-admin/utils/kestrel'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'

const DEFAULT_SORT = '-updatedAt'

export function useListUrlState(schema: ListedCollection) {
  const route = useRoute()
  const capabilities = useCapabilities()
  const maxLimit = computed(() => capabilities.verbMaxLimit(schema.name, 'list'))
  const router = useRouter()
  const chosenPerPage = usePreferenceCookie<number>('kestrel-list-per-page', {
    default: () => clampPerPage(DEFAULT_PER_PAGE, maxLimit.value),
    read: (stored) => rememberedPerPage(stored, maxLimit.value),
  })
  const validSortKeys = sortableKeys(schema)
  const defaultSort = validSortKeys.has('updatedAt') ? DEFAULT_SORT : ([...validSortKeys][0] ?? DEFAULT_SORT)

  function firstStr(v: unknown): string | undefined {
    const s = Array.isArray(v) ? (v as unknown[])[0] : v
    return typeof s === 'string' ? s : undefined
  }

  const sort = computed(() => {
    const s = firstStr(route.query.sort)
    return s && isValidSort(s, validSortKeys) ? s : defaultSort
  })
  const page = computed(() => {
    const p = Number(firstStr(route.query.page))
    return Number.isFinite(p) && p >= 1 ? Math.floor(p) : 1
  })
  const perPage = computed(() => {
    const fromUrl = Number(firstStr(route.query.perPage))
    return fromUrl >= 1 ? clampPerPage(fromUrl, maxLimit.value) : chosenPerPage.value
  })

  if (import.meta.client) {
    watch(
      [() => firstStr(route.query.perPage), perPage, maxLimit],
      ([fromUrl, shown, max]) => {
        if (max === undefined || fromUrl === undefined || Number(fromUrl) === shown) return
        void router.replace({ query: { ...route.query, perPage: shown } })
      },
      { immediate: true },
    )
  }

  function go(patch: Partial<{ sort: string; page: number; perPage: number }>, mode: 'push' | 'replace') {
    const next = { sort: sort.value, page: page.value, perPage: perPage.value, ...patch }
    const locale = route.query.locale
    return router[mode]({
      query: {
        sort: next.sort,
        page: next.page,
        perPage: next.perPage,
        ...(typeof locale === 'string' ? { locale } : {}),
      },
    })
  }

  const setSort = (f: string) => go({ sort: toggleSort(sort.value, f), page: 1 }, 'replace')
  const setPage = (p: number) => go({ page: p }, 'push')

  const clampPage = (p: number) => go({ page: p }, 'replace')
  const setPerPage = (n: number) => {
    const chosen = clampPerPage(n, maxLimit.value)
    chosenPerPage.value = chosen
    return go({ perPage: chosen, page: 1 }, 'replace')
  }

  return { sort, page, perPage, maxLimit, setSort, setPage, clampPage, setPerPage }
}
