import { computed, onUnmounted, ref, shallowRef, watch, type ComputedRef, type ShallowRef } from 'vue'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { failureDisplay } from '../utils/api-failure'
import { isMany, jobRequestFailure } from '../utils/bulk-jobs'
import type { DisplayText } from '../utils/display-text'
import type { EntriesRead } from '../utils/list-reader'
import { useT } from '#kestrel-admin/composables/useT'

type Action = string | AdminTransition

export interface TooMany {
  hits: number
  most: number
  sifted?: boolean
}

/** What the bar of a selection says about entries the list does not show, and about how many an action takes. */
export interface SelectionScope {
  /** How many chosen entries the list does not show. */
  elsewhere: number
  /** Offers to choose all `hits` entries; `read` counts them while they are read. */
  all?: { hits: number; read?: number }
  /** The list has more entries than one job takes, so that all of them cannot be chosen; `sifted` where the page hides some of them by itself. */
  tooMany?: TooMany
  /** More entries are chosen than one job takes; `blocks` tells which actions run as a job, by the same names as below. */
  tooManyChosen?: { most: number; blocks: (action: Action) => boolean }
  /** Which actions run in the tab and take no selection of this size: a transition, or an action by its key in the schema. */
  tooManyHere?: { most: number; blocks: (action: Action) => boolean }
}

export interface SelectAllOptions<Entry> {
  /** The most entries one job takes, where an action of the list can run as one; without it there is no choice of all. */
  most: () => number | undefined
  /** The most entries an action takes that runs in the tab. */
  mostHere: () => number
  runsHere: (action: Action) => boolean
  /** How many entries the server lists, and how many of them the page shows. */
  total: () => number
  shown: () => number
  paged: () => boolean
  /** Whether the page hides listed entries by itself, so that `total` does not tell how many can be chosen. */
  sifted?: () => boolean
  /** The ids of the chosen entries, and how many of them the list does not show. */
  chosen: () => ReadonlySet<string>
  elsewhere: () => number
  /** How much is chosen in all, where a choice also holds what is no entry of the list. */
  held?: () => number
  choose: (entries: ReadonlyMap<string, Entry>) => void
  /** What is chosen, as the bar counts it. */
  chosenText: () => string
  /** Says that the list changed while it was read, so that only `chosen` of its `total` entries are chosen. */
  changedText: (chosen: number, total: number) => DisplayText
  /** Says why all entries cannot be chosen, for a list that turned out too long while it was read. */
  tooManyText: (tooMany: TooMany) => string
  /** Says that the list could not be read, so that the `chosen` entries stay as they are. */
  unreadText: (chosen: number) => string
  /** Reads the list and names every entry to choose; `null` once `signal` stopped it. */
  read: (reading: {
    signal: AbortSignal
    onBatch: (read: readonly unknown[], total: number) => void
  }) => Promise<(Omit<EntriesRead<readonly [string, Entry]>, 'moved'> & { missing: boolean }) | null>
}

/**
 * Chooses every entry of a list that shows only a page of them: reads them all once, with the version each has then. The
 * selection stays as it was when the reading is stopped or fails; the reading ends once nothing is chosen any more, and
 * once the list proves longer than one job takes.
 */
export function useSelectAll<Entry>(opts: SelectAllOptions<Entry>): {
  scope: ComputedRef<SelectionScope>
  /** What went wrong, for the list to show; `retry` where reading again may help. */
  notice: Readonly<ShallowRef<{ text: DisplayText; tone: 'warning' | 'error'; retry: boolean } | null>>
  /** What a screen reader hears after a stop. */
  said: ComputedRef<string | undefined>
  reading: ComputedRef<boolean>
  run: () => Promise<void>
  stop: () => void
} {
  const { t } = useT()
  const threshold = useRuntimeConfig().public.kestrelBulkThreshold

  const read = ref<number>()
  const notice = shallowRef<{ text: DisplayText; tone: 'warning' | 'error'; retry: boolean } | null>(null)
  const stopped = ref(false)
  const counted = ref<{ total: number; listed: number; takes: number }>()
  let current: AbortController | null = null

  const size = computed(() => opts.chosen().size)
  const held = computed(() => opts.held?.() ?? size.value)
  const sifted = () => opts.sifted?.() === true
  const found = computed(() => (counted.value?.total === opts.total() ? counted.value : undefined))
  const hits = computed(() => found.value?.listed ?? opts.total())

  const scope = computed<SelectionScope>(() => {
    const most = opts.most()
    const mostHere = opts.mostHere()
    const limit = opts.paged() && hits.value > opts.shown() ? most : undefined
    const overLimit = most !== undefined && size.value > most && isMany(size.value, threshold)
    const offered =
      limit !== undefined &&
      hits.value <= limit &&
      (size.value < (found.value?.takes ?? hits.value) || read.value !== undefined)
    return {
      elsewhere: opts.elsewhere(),
      ...(offered ? { all: { hits: hits.value, ...(read.value === undefined ? {} : { read: read.value }) } } : {}),
      ...(overLimit ? { tooManyChosen: { most, blocks: (action) => !opts.runsHere(action) } } : {}),
      ...(!overLimit && limit !== undefined && hits.value > limit
        ? { tooMany: { hits: hits.value, most: limit, ...(sifted() ? { sifted: true } : {}) } }
        : {}),
      ...(size.value > mostHere ? { tooManyHere: { most: mostHere, blocks: opts.runsHere } } : {}),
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

  async function run() {
    const limit = opts.most()
    if (current !== null || limit === undefined) return
    const mine = (current = new AbortController())
    const before = [...opts.chosen()]
    const total = opts.total()
    notice.value = null
    stopped.value = false
    read.value = 0
    try {
      const all = await opts.read({
        signal: mine.signal,
        onBatch: (rows, now) => {
          if (now > limit) {
            counted.value = { total, listed: now, takes: now }
            stopped.value = true
            mine.abort()
          } else if (current === mine) read.value = rows.length
        },
      })
      if (all === null || mine.signal.aborted) return
      const entries = new Map(all.rows)
      for (const id of before) if (!opts.chosen().has(id)) entries.delete(id)
      opts.choose(entries)
      counted.value = {
        total,
        listed: all.missing || sifted() ? all.total : all.rows.length,
        takes: all.missing ? all.total : all.rows.length,
      }
      if (all.missing)
        notice.value = { text: opts.changedText(all.rows.length, all.total), tone: 'warning', retry: false }
    } catch (e) {
      if (mine.signal.aborted) return
      const error = toApiError(e)
      notice.value = {
        text: failureDisplay(t, jobRequestFailure(t, error, opts.unreadText(size.value)), error),
        tone: 'error',
        retry: true,
      }
    } finally {
      if (current === mine) end()
    }
  }

  const stopHeld = watch(
    [held, size],
    ([now]) => {
      stopped.value = false
      if (now > 0 && notice.value?.retry !== true) return
      notice.value = null
      if (now > 0) return
      end()
      counted.value = undefined
    },
    { flush: 'sync' },
  )
  onUnmounted(() => {
    stopHeld()
    end()
  })

  const saidStopped = () => {
    const { tooMany } = scope.value
    const text = t('list.selectAllStopped', { count: opts.chosenText() })
    return tooMany === undefined ? text : `${text}. ${opts.tooManyText(tooMany)}`
  }

  return {
    scope,
    notice,
    reading: computed(() => read.value !== undefined),
    run,
    stop,
    said: computed(() => (stopped.value ? saidStopped() : undefined)),
  }
}
