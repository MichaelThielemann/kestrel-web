import { onMounted, onUnmounted, ref } from 'vue'
import { sameFieldValue, type StoredRecord } from '../utils/save-conflict'

/** What the editor tells about a record changed elsewhere while its tab was in the background. */
export interface StoredChange {
  /** When the stored record was last written. */
  at: number
  /** Who wrote the newest version, when the record keeps versions. */
  author: string | null
  /** The form held no edits and shows the stored record now. */
  reloaded: boolean
  /** The form shows the stored record and still holds its unsaved edits. */
  merged?: boolean
  /** The status the stored record has now, when it is another one than the form was read with. */
  status?: string
}

export interface UseEditFormFreshnessOptions {
  /** Whether a check may run now: the record is stored and no save, conflict or load is under way. */
  enabled: () => boolean
  dirty: () => boolean
  /**
   * Whether the form holds a step to undo or redo, having been edited since it was last read or saved. Whether a text
   * field can redo its own undo cannot be asked, so a step to undo counts too.
   */
  hasSteps: () => boolean
  loadedUpdatedAt: () => number | null
  fieldKeys: () => string[]
  /** The locale being edited; the block aliases count only in it. */
  locale: () => string
  baseline: () => Record<string, unknown>
  /** Reads the record as stored now without counting as activity of the person editing. */
  readStored: () => Promise<StoredRecord | null>
  /** Shows `stored` in the form in place of what it holds. */
  apply: (stored: StoredRecord) => void
  /** Takes `updatedAt` as the version the form was read from, for a stored record whose fields equal the form's baseline. */
  adopt: (updatedAt: number) => void
  /** Moves a form with edits to `stored` when that changes how it saves; `false` leaves the form as it is. */
  follow?: (stored: StoredRecord) => boolean
  /** A count that grows with every operation on the form; a read that began under another count is dropped. */
  epoch?: () => number
  /** Whether the entry under `stored` was written although its `updatedAt` is the one the form was read from. */
  entryMoved?: (stored: StoredRecord) => boolean
  /** The status of `stored` when it is another one than the form was read with. */
  statusChange?: (stored: StoredRecord) => string | undefined
  /** Hears of a record stored elsewhere, before the form takes anything of it. */
  changed?: (stored: StoredRecord) => void
  /** Runs a flow that may replace the values of the form, from its question or read until they are replaced. */
  replacing: <T>(flow: () => Promise<T>) => Promise<T>
  /** Discards the form's edits after asking and loads the stored record. */
  reload: () => Promise<void>
  confirmDiscard: () => Promise<boolean>
  /** The name of whoever wrote the newest version; `null` when the record keeps no versions. */
  author: () => Promise<string | null>
}

/**
 * Checks, whenever the editor's tab becomes visible again, whether the record was stored anew elsewhere. A form
 * without edits and without a step to undo or redo loads the stored record and says so. Any other form keeps what it
 * holds and offers to load the stored record when a field differs from what the form was read from. When no field
 * differs, the stored record becomes the version the form was read from.
 */
export function useEditFormFreshness(opts: UseEditFormFreshnessOptions) {
  const change = ref<StoredChange | null>(null)
  let checking = false
  let disposed = false
  let onVisibility: (() => void) | null = null

  function differs(stored: StoredRecord): boolean {
    const baseline = opts.baseline()
    return opts.fieldKeys().some((key) => !sameFieldValue(key, stored.values[key], baseline[key], opts.locale()))
  }

  async function check(): Promise<void> {
    if (checking || !opts.enabled()) return
    checking = true
    await opts.replacing(follow)
  }

  async function follow(): Promise<void> {
    try {
      const epoch = opts.epoch?.()
      const stored = await opts.readStored()
      if (disposed || stored === null || epoch !== opts.epoch?.() || !opts.enabled()) return
      const moved = opts.entryMoved?.(stored) === true
      if (stored.updatedAt === opts.loadedUpdatedAt()) {
        if (!moved) return
        if (!differs(stored)) {
          opts.adopt(stored.updatedAt)
          return
        }
      }
      opts.changed?.(stored)
      const dirty = opts.dirty()
      if (!dirty && !opts.hasSteps()) {
        opts.apply(stored)
        change.value = { at: stored.updatedAt, author: null, reloaded: true }
      } else if (dirty && opts.follow?.(stored) === true) {
        return
      } else if (differs(stored)) {
        const status = opts.statusChange?.(stored)
        change.value = { at: stored.updatedAt, author: null, reloaded: false, ...(status === undefined ? {} : { status }) }
      } else {
        opts.adopt(stored.updatedAt)
        return
      }
      const author = await opts.author()
      if (!disposed && change.value?.at === stored.updatedAt) change.value = { ...change.value, author }
    } catch {
      return
    } finally {
      checking = false
    }
  }

  async function notice(at: number, known: Pick<StoredChange, 'merged' | 'status'> = {}): Promise<void> {
    change.value = { at, author: null, reloaded: false, ...known }
    try {
      const author = await opts.author()
      if (!disposed && change.value?.at === at) change.value = { ...change.value, author }
    } catch {
      return
    }
  }

  async function reload(): Promise<void> {
    await opts.replacing(async () => {
      if (!await opts.confirmDiscard() || disposed) return
      change.value = null
      await opts.reload()
    })
  }

  function dismiss(): void {
    change.value = null
  }

  onMounted(() => {
    onVisibility = () => {
      if (!document.hidden) void check()
    }
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
  })

  onUnmounted(() => {
    disposed = true
    if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
    onVisibility = null
  })

  return { change, check, notice, reload, dismiss }
}
