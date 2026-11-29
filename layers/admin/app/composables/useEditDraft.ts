import { onUnmounted, ref, watch } from 'vue'
import { browserDraftStore, draftKey, noDraftStore, type DraftStore } from '../utils/draft-store'
import { snapshotValues, valuesEqual } from '../utils/edit-form'

const WRITE_DELAY_MS = 500

export interface UseEditDraftOptions {
  /** The signed-in account's id, held from the moment the editor opens. Without one nothing is kept. */
  account: string | null
  collection: string
  id: string
  locale: () => string
  values: Record<string, unknown>
  dirty: () => boolean
  /** The `updatedAt` of the record as loaded or last saved; `null` for a new record. */
  loadedUpdatedAt: () => number | null
  fieldKeys: () => string[]
  /** Puts one value into the form so that the record is dirty and an undo takes the restore back in one step. */
  apply: (name: string, value: unknown) => void
  store?: DraftStore
  delayMs?: number
}

export interface DraftOffer {
  /** The values of the draft that differ from the loaded record, by field. */
  changes: Record<string, unknown>
  /** The draft carries another `updatedAt` than the loaded record. */
  stale: boolean
}

/**
 * Keeps the unsaved content of an editor in the browser, offers it again when the record is opened next time and drops
 * it once the record is saved. `begin` reads the stored draft and starts keeping the form; `afterSave` follows every
 * successful save.
 */
export function useEditDraft(opts: UseEditDraftOptions) {
  const { values, dirty } = opts
  const store = opts.account === null ? noDraftStore : (opts.store ?? browserDraftStore())
  const key = () => draftKey(opts.account ?? '', opts.collection, opts.id, opts.locale())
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
    if (dirty()) {
      const entry = { values: snapshotValues(values), updatedAt: opts.loadedUpdatedAt(), savedAt: Date.now() }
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

  watch(values, schedule, { deep: true, flush: 'sync' })

  onUnmounted(() => {
    if (timer !== null && offer.value === null) writeNow()
    if (timer !== null) clearTimeout(timer)
    timer = null
  })

  async function begin(): Promise<void> {
    const stored = await store.get(key()).catch(() => undefined)
    if (stored) {
      const changes: Record<string, unknown> = {}
      for (const name of opts.fieldKeys()) {
        if (name in stored.values && !valuesEqual(stored.values[name], values[name])) changes[name] = stored.values[name]
      }
      if (Object.keys(changes).length > 0) offer.value = { changes, stale: (stored.updatedAt ?? null) !== opts.loadedUpdatedAt() }
      else enqueue(() => store.remove(key()))
    }
    started = true
  }

  function restore(): void {
    const pending = offer.value
    if (!pending) return
    offer.value = null
    for (const [name, value] of Object.entries(pending.changes)) opts.apply(name, value)
  }

  function discard(): void {
    offer.value = null
    const draftKeyNow = key()
    enqueue(() => store.remove(draftKeyNow))
  }

  function afterSave(): void {
    offer.value = null
    writeNow()
  }

  return { offer, begin, restore, discard, afterSave }
}
