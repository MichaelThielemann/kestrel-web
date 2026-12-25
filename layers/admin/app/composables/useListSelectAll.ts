import { computed, onUnmounted, ref, shallowRef, watch, type ComputedRef } from 'vue'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { failureDisplay } from '../utils/api-failure'
import { isMany, jobRequestFailure, startsFromList } from '../utils/bulk-jobs'
import { formatCount } from '../utils/count-format'
import { countMessage } from '../utils/count-message'
import type { DisplayText } from '../utils/display-text'
import { readField } from '../utils/entry-field'
import { largestPerPage } from '../utils/kestrel/list-limits'
import type { ListedEntry } from '../utils/listed-entry'
import { readEntries, type ListVerb } from '../utils/list-reader'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

type Row = Record<string, unknown>

const byName = new Intl.Collator([], { numeric: true, sensitivity: 'base' })

/** What the bar of a selection says about entries the list does not show, and about how many an action takes. */
export interface SelectionScope {
  /** How many chosen entries the list does not show. */
  elsewhere: number
  /** Offers to choose all `hits` entries; `read` counts them while they are read. */
  all?: { hits: number, read?: number }
  /** The list has more entries than one job takes, so that all of them cannot be chosen. */
  tooMany?: { hits: number, most: number }
  /** More entries are chosen than one job takes; `blocks` tells which actions run as a job, by the same names as below. */
  tooManyChosen?: { most: number, blocks: (action: string | AdminTransition) => boolean }
  /** Which actions run in the tab and take no selection of this size: a transition, or an action by its key in `collections[].bulk`. */
  tooManyHere?: { most: number, blocks: (action: string | AdminTransition) => boolean }
}

interface SelectAllOptions {
  collection: () => string
  locale: () => string | undefined
  verb: () => ListVerb
  titleKey: () => string | undefined
  describe: (row: Row, otherName?: unknown) => ListedEntry
  total: () => number
  shown: () => number
  paged: () => boolean
  maxLimit: () => number | undefined
  selection: { selected: ReadonlySet<string>, elsewhere: Readonly<{ value: number }>, choose: (entries: ReadonlyMap<string, ListedEntry>) => void }
}

/**
 * Chooses every entry of a list that shows only a page of them: reads them all once, with the version each has then. The
 * selection stays as it was when the reading is stopped or fails; one that is cleared meanwhile stops it.
 */
export function useListSelectAll(opts: SelectAllOptions): {
  scope: ComputedRef<SelectionScope>
  /** What went wrong, for the list to show; `retry` where reading again may help. */
  notice: Readonly<{ value: { text: DisplayText, tone: 'warning' | 'error', retry: boolean } | null }>
  /** What a screen reader hears after a stop. */
  said: ComputedRef<string | undefined>
  reading: ComputedRef<boolean>
  run: () => Promise<void>
  stop: () => void
} {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const jobs = useBulkJobs()
  const { primary } = useContentLocales()
  const { schema } = useSchema()
  const { t, lang } = useT()
  const threshold = useRuntimeConfig().public.kestrelBulkThreshold
  const { selected, elsewhere, choose } = opts.selection

  const read = ref<number>()
  const notice = shallowRef<{ text: DisplayText, tone: 'warning' | 'error', retry: boolean } | null>(null)
  const stopped = ref(false)
  const counted = ref<{ total: number, hits: number }>()
  let current: AbortController | null = null

  const startable = computed(() => (jobs.available.value ? schema.value?.collections.find((c) => c.name === opts.collection()) : undefined))
  const most = computed(() => (startable.value !== undefined && startsFromList(startable.value) ? schema.value?.bulkMaxEntries : undefined))
  const runsHere = (action: string | AdminTransition) => startable.value === undefined || (typeof action === 'string' ? startable.value.bulk?.[action] : action.bulk) === undefined
  const hits = computed(() => (counted.value?.total === opts.total() ? counted.value.hits : opts.total()))
  const mostHere = computed(() => largestPerPage(opts.maxLimit()))

  const scope = computed<SelectionScope>(() => {
    const limit = opts.paged() && hits.value > opts.shown() ? most.value : undefined
    const chosen = selected.size
    const overLimit = most.value !== undefined && chosen > most.value && isMany(chosen, threshold)
    const offered = limit !== undefined && hits.value <= limit && (chosen < hits.value || read.value !== undefined)
    return {
      elsewhere: elsewhere.value,
      ...(offered ? { all: { hits: hits.value, ...(read.value === undefined ? {} : { read: read.value }) } } : {}),
      ...(overLimit ? { tooManyChosen: { most: most.value, blocks: (action) => !runsHere(action) } } : {}),
      ...(!overLimit && limit !== undefined && hits.value > limit ? { tooMany: { hits: hits.value, most: limit } } : {}),
      ...(chosen > mostHere.value ? { tooManyHere: { most: mostHere.value, blocks: runsHere } } : {}),
    }
  })

  function end() {
    current?.abort()
    current = null
    read.value = undefined
  }

  function stop() {
    if (current === null) return
    end()
    stopped.value = true
  }

  async function namesOf(rows: readonly Row[]): Promise<ReadonlyMap<string, unknown>> {
    const locale = opts.locale()
    const field = opts.titleKey() ?? 'title'
    if (!locale || locale === primary.value) return new Map()
    const ids = rows.filter((row) => row[field] == null).map((row) => String(row.id))
    return readField({ api, capabilities }, { collection: opts.collection(), field, locale: primary.value, ids, entries: opts.verb() === 'listAll' ? opts.total() : undefined })
  }

  async function run() {
    const limit = most.value
    if (current !== null || limit === undefined) return
    const mine = current = new AbortController()
    const before = [...selected]
    const total = opts.total()
    const verb = opts.verb()
    notice.value = null
    stopped.value = false
    read.value = 0
    try {
      const all = await readEntries({ api, capabilities }, {
        collection: opts.collection(), verb, sort: 'id', locale: opts.locale() || undefined, signal: mine.signal,
        onBatch: (rows, now) => {
          if (now > limit) {
            counted.value = { total, hits: now }
            mine.abort()
          } else if (current === mine) read.value = rows.length
        },
      })
      const names = all === null ? null : await namesOf(all.rows)
      if (all === null || names === null || mine.signal.aborted) return
      const described = all.rows.map((row) => [String(row.id), opts.describe(row, names.get(String(row.id)))] as const)
      const entries = new Map(described.sort(([, a], [, b]) => byName.compare(a.name ?? '', b.name ?? '')))
      for (const id of before) if (!selected.has(id)) entries.delete(id)
      const missing = all.rows.length < all.total && (all.moved || verb === 'listAll')
      choose(entries)
      counted.value = { total, hits: missing ? all.total : all.rows.length }
      if (missing) {
        const text = t('reason.listSelection.hits-changed', { n: all.rows.length, total: all.total })
        notice.value = { text: { message: text, fix: t('reason.listSelection.hits-changed.fix', { button: t('list.selectAllHits', { n: formatCount(all.total, lang.value) }) }) }, tone: 'warning', retry: false }
      }
    } catch (e) {
      if (mine.signal.aborted) return
      const error = toApiError(e)
      notice.value = { text: failureDisplay(t, jobRequestFailure(t, error, countMessage(t, 'reason.listSelection.read-failed', selected.size)), error), tone: 'error', retry: true }
    } finally {
      if (current === mine) end()
    }
  }

  const stopSize = watch(() => selected.size, (size) => {
    stopped.value = false
    if (size > 0 && notice.value?.retry !== true) return
    notice.value = null
    if (size > 0) return
    end()
    counted.value = undefined
  }, { flush: 'sync' })
  onUnmounted(() => {
    stopSize()
    end()
  })

  return {
    scope, notice, reading: computed(() => read.value !== undefined), run, stop,
    said: computed(() => (stopped.value ? t('list.selectAllStopped', { count: countMessage(t, 'selection.count', selected.size) }) : undefined)),
  }
}
