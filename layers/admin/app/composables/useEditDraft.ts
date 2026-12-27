import { computed, onUnmounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { beforeAccountLeave, type LeaveItem } from '../utils/account-state'
import { browserDraftStore, draftKey, noDraftStore, type DraftStore } from '../utils/draft-store'
import { snapshotValues, valuesEqual } from '../utils/edit-form'
import type { FieldContentEqual } from '../utils/field-content'

const WRITE_DELAY_MS = 500
const READ_TIMEOUT_MS = 2000

export interface UseEditDraftOptions {
  /** The app's base URL, so two sites on one origin keep their own drafts. */
  site: string
  /** The signed-in account's id, held from the moment the editor opens. Without one nothing is kept. */
  account: string | null
  collection: string
  id: string
  locale: () => string
  values: Record<string, unknown>
  /** Changes on every write to `values`; watched in place of a deep watch over them when given. */
  valuesRevision?: Readonly<Ref<number>>
  /** The fields whose value differs from the saved record; only these are kept. */
  dirtyKeys: () => string[]
  /** Compares two values of a field by what they hold; without it every difference counts. */
  equal?: FieldContentEqual
  /** Whether the value a field holds stands for `null`. */
  isNull?: (name: string) => boolean
  /** Whether a field stands for `null` in the form or in a draft only, where that is another content than an empty value. */
  nullDiffers?: (name: string, isNull: boolean) => boolean
  /** The `updatedAt` of the record as loaded or last saved; `null` for a new record. */
  loadedUpdatedAt: () => number | null
  fieldKeys: () => string[]
  /** What the person calls the record; named when the page says what a reload keeps or loses. */
  label?: () => string
  /** The changed values as text a person can read and copy. */
  describe?: (changed: Record<string, unknown>) => Promise<string>
  /** What fields hold that is no value yet, which no draft keeps. */
  held?: () => { label: string; text: string }[]
  /**
   * Puts one value into the form so that the record is dirty and an undo takes the restore back in one step. `isNull`
   * tells whether the value stands for `null`; `undefined` where the draft does not say.
   */
  apply: (name: string, value: unknown, isNull: boolean | undefined) => void
  store?: DraftStore
  delayMs?: number
}

export interface DraftOffer {
  /** The values of the draft that differ from the loaded record, by field. */
  changes: Record<string, unknown>
  /** The fields of the draft whose empty value stands for `null`; missing where the draft does not say. */
  nulls?: readonly string[]
  savedAt: number
  /** The draft carries another `updatedAt` than the loaded record. */
  stale: boolean
}

/**
 * Keeps the unsaved content of an editor in the browser, offers it again when the record is opened next time and drops
 * it once the record is saved. `begin` reads the stored draft and starts keeping the form; `afterSave` follows every
 * successful save.
 */
export function useEditDraft(opts: UseEditDraftOptions) {
  const { values } = opts
  const equal: FieldContentEqual = opts.equal ?? ((_, a, b) => valuesEqual(a, b))
  const inForm = (name: string, value: unknown, nulls: readonly string[] | undefined): boolean =>
    equal(name, value, values[name]) && (nulls === undefined || opts.nullDiffers?.(name, nulls.includes(name)) !== true)
  const store = opts.account === null ? noDraftStore : (opts.store ?? browserDraftStore())
  const key = () => draftKey(opts.site, opts.account ?? '', opts.collection, opts.id, opts.locale())
  const offer = ref<DraftOffer | null>(null)

  let started = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let queue: Promise<unknown> = Promise.resolve()

  function enqueue(task: () => Promise<unknown>): void {
    queue = queue.then(task, task).catch(() => undefined)
  }

  function writeNow(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const draftKeyNow = key()
    const changed = opts.dirtyKeys()
    if (changed.length > 0) {
      const kept = Object.fromEntries(changed.map((name) => [name, values[name]]))
      const entry = {
        values: snapshotValues(kept),
        nulls: changed.filter((name) => opts.isNull?.(name) === true),
        updatedAt: opts.loadedUpdatedAt(),
        savedAt: Date.now(),
      }
      enqueue(() => store.put(draftKeyNow, entry))
    } else {
      enqueue(() => store.remove(draftKeyNow))
    }
  }

  function schedule(): void {
    if (!started || offer.value !== null) return
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(writeNow, opts.delayMs ?? WRITE_DELAY_MS)
  }

  if (opts.valuesRevision) watch(opts.valuesRevision, schedule)
  else watch(values, schedule, { deep: true })

  async function leaveReport(): Promise<LeaveItem[]> {
    if (!started) return []
    const what = opts.label?.() ?? opts.collection
    const held = (opts.held?.() ?? []).map(({ label, text }) => `${label}: ${text}`).join('\n')
    const unkept: LeaveItem[] = held === '' ? [] : [{ kind: 'lost', what, text: held }]
    return [...(opts.dirtyKeys().length > 0 ? await changesReport(what) : []), ...unkept]
  }

  async function changesReport(what: string): Promise<LeaveItem[]> {
    const changed = Object.fromEntries(opts.dirtyKeys().map((name) => [name, values[name]]))
    const describe =
      opts.describe ??
      ((entries) =>
        Promise.resolve(
          Object.entries(entries)
            .map(([name, value]) => `${name}: ${String(value)}`)
            .join('\n'),
        ))
    const text = await describe(changed)
    const older = offer.value
    if (older !== null)
      return [
        {
          kind: 'older-draft',
          what,
          text,
          savedAt: older.savedAt,
          replace: async () => {
            offer.value = null
            writeNow()
            await within(queue)
          },
        },
      ]
    writeNow()
    await within(queue)
    const stored = await within(store.get(key()))
    return stored !== undefined && valuesEqual(stored.values, snapshotValues(changed))
      ? [{ kind: 'kept', what }]
      : [{ kind: 'lost', what, text }]
  }
  const stopReporting = beforeAccountLeave(leaveReport)

  onUnmounted(() => {
    stopReporting()
    if (started && offer.value === null && (timer !== null || opts.dirtyKeys().length > 0)) writeNow()
    if (timer !== null) clearTimeout(timer)
    timer = null
  })

  async function within<T>(answer: Promise<T>): Promise<T | undefined> {
    let giveUp: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<undefined>((resolve) => {
      giveUp = setTimeout(() => resolve(undefined), READ_TIMEOUT_MS)
    })
    try {
      return await Promise.race([answer.catch(() => undefined), timeout])
    } finally {
      clearTimeout(giveUp)
    }
  }

  async function begin(): Promise<void> {
    const stored = await within(store.get(key()))
    if (stored) {
      const changes: Record<string, unknown> = {}
      for (const name of opts.fieldKeys()) {
        if (name in stored.values && !inForm(name, stored.values[name], stored.nulls))
          changes[name] = stored.values[name]
      }
      if (Object.keys(changes).length > 0)
        offer.value = {
          changes,
          ...(stored.nulls === undefined ? {} : { nulls: stored.nulls }),
          savedAt: stored.savedAt,
          stale: (stored.updatedAt ?? null) !== opts.loadedUpdatedAt(),
        }
      else enqueue(() => store.remove(key()))
    }
    started = true
  }

  function restore(): void {
    const pending = offer.value
    if (!pending) return
    offer.value = null
    for (const [name, value] of Object.entries(pending.changes)) opts.apply(name, value, pending.nulls?.includes(name))
  }

  function discard(): void {
    offer.value = null
    const draftKeyNow = key()
    enqueue(() => store.remove(draftKeyNow))
  }

  function keep(changes: Record<string, unknown>, updatedAt: number | null, nulls: string[] = []): void {
    if (Object.keys(changes).length === 0) return
    if (timer !== null) clearTimeout(timer)
    timer = null
    const entry = { values: snapshotValues(changes), nulls, updatedAt, savedAt: Date.now() }
    const draftKeyNow = key()
    enqueue(() => store.put(draftKeyNow, entry))
    offer.value = { changes: entry.values, nulls, savedAt: entry.savedAt, stale: updatedAt !== opts.loadedUpdatedAt() }
  }

  function afterSave(): void {
    offer.value = null
    writeNow()
  }

  const offerMatchesForm = computed(() => {
    void opts.valuesRevision?.value
    const pending = offer.value
    return (
      pending !== null && Object.entries(pending.changes).every(([name, value]) => inForm(name, value, pending.nulls))
    )
  })
  watch(
    offerMatchesForm,
    (matches) => {
      if (!matches) return
      offer.value = null
      schedule()
    },
    { flush: 'sync' },
  )

  return { offer, begin, restore, discard, keep, afterSave }
}
