import type { DisplayText } from '../utils/display-text'
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import type { ListPage } from '#kestrel-admin/types/api'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { readField } from '../utils/entry-field'
import type { ListVerb } from '../utils/list-reader'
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
}

export function useListRows(opts: ListRowsOptions): {
  rows: Ref<Record<string, unknown>[]>
  total: Ref<number>
  /** How many entries the collection has, also where only those with a working copy are listed. */
  entries: Readonly<Ref<number | undefined>>
  /** What the list is read with. */
  verb: () => ListVerb
  /** The chosen page size, or what the route of `verb` serves at once if that is less. */
  perPage: ComputedRef<number>
  fallbackTitles: Ref<Record<string, string>>
  error: Ref<DisplayText | null>
  totalPages: ComputedRef<number>
  fetchRows: () => Promise<void>
  /**
   * Reads the page again in the background: keeps what is shown until the answer is there, and after a failure. An
   * answer that comes when `wanted` does not hold is not used; the promise then resolves with `false`.
   */
  reloadQuietly: (wanted?: () => boolean) => Promise<boolean>
  /** Whether the rows shown came from such a reload, for the requests that follow them. */
  quiet: Ref<boolean>
} {
  const { t } = useT()
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { primary } = useContentLocales()
  const rows = ref<Record<string, unknown>[]>([])
  const total = ref(0)
  const entries = ref<number>()
  const verb = (): ListVerb =>
    opts.copiesOnly?.value === true && capabilities.hasVerb(opts.collection.value, 'listWorkingCopies')
      ? 'listWorkingCopies'
      : 'listAll'
  const perPage = computed(() =>
    Math.min(opts.perPage.value, capabilities.verbMaxLimit(opts.collection.value, verb()) ?? opts.perPage.value),
  )

  const fallbackTitles = ref<Record<string, string>>({})

  const error = ref<DisplayText | null>(null)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)))

  const quiet = ref(false)
  let seq = 0
  let clamping = false
  let asked = 0

  function query(locale: string | undefined, offset: number) {
    return { limit: perPage.value, offset, sort: opts.sort.value, ...(locale ? { locale } : {}) }
  }

  async function readTitles(
    read: ListVerb,
    field: string,
    nameless: readonly string[],
    offset: number,
    background: boolean,
  ): Promise<Iterable<[string, unknown]>> {
    if (read === 'listWorkingCopies') {
      return readField(
        { api, capabilities },
        {
          collection: opts.collection.value,
          field,
          locale: primary.value,
          ids: nameless,
          entries: entries.value,
          background,
        },
      )
    }
    const page = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(opts.collection.value, read), {
      query: query(primary.value, offset),
      background,
    })
    return page.items.map((row) => [String(row.id), row[field]])
  }

  async function loadFallbackTitles(
    read: ListVerb,
    items: Record<string, unknown>[],
    locale: string | undefined,
    offset: number,
    mine: number,
    background: boolean,
  ) {
    if (!background) fallbackTitles.value = {}
    if (!locale || locale === primary.value) return
    const field = opts.titleKey?.() ?? 'title'
    const nameless = items.filter((row) => row[field] == null).map((row) => String(row.id))
    if (nameless.length === 0) return
    try {
      const titles = await readTitles(read, field, nameless, offset, background)
      if (mine !== seq) return
      fallbackTitles.value = Object.fromEntries(
        [...titles].filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''),
      )
    } catch {
      fallbackTitles.value = {}
    }
  }

  async function load(background: boolean, wanted: () => boolean = () => true): Promise<boolean> {
    const mine = ++seq
    const locale = opts.locale()
    const offset = (opts.page.value - 1) * perPage.value
    try {
      const read = verb()
      const res = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(opts.collection.value, read), {
        query: query(locale, offset),
        background,
      })
      if (mine !== seq) return true
      if (!wanted()) return false
      quiet.value = background
      rows.value = res.items
      total.value = res.total
      if (read === 'listAll') entries.value = res.total
      error.value = null

      if (res.items.length === 0 && res.total > 0 && opts.page.value > 1) {
        clamping = background
        opts.clampPage(Math.max(1, Math.ceil(res.total / perPage.value)))
      }
      await loadFallbackTitles(read, res.items, locale, offset, mine, background)
    } catch (e) {
      if (mine !== seq || background) return true
      error.value = apiErrorDisplay(t, e, t('list.loadError'))
    }
    return true
  }

  async function fetchRows() {
    const background = clamping
    clamping = false
    asked += 1
    try {
      await load(background)
    } finally {
      asked -= 1
    }
  }

  async function reloadQuietly(wanted?: () => boolean): Promise<boolean> {
    return asked > 0 || load(true, wanted)
  }

  if (opts.copiesOnly) {
    watch(opts.copiesOnly, () => {
      if (opts.page.value === 1) void fetchRows()
      else opts.clampPage(1)
    })
  }

  return { rows, total, entries, verb, perPage, fallbackTitles, error, totalPages, fetchRows, reloadQuietly, quiet }
}
