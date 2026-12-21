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
}

export interface UseEditFormFreshnessOptions {
  /** Whether a check may run now: the record is stored and no save, conflict or load is under way. */
  enabled: () => boolean
  dirty: () => boolean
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
  /** Discards the form's edits after asking and loads the stored record. */
  reload: () => Promise<void>
  confirmDiscard: () => boolean
  /** The name of whoever wrote the newest version; `null` when the record keeps no versions. */
  author: () => Promise<string | null>
}

/**
 * Checks, whenever the editor's tab becomes visible again, whether the record was stored anew elsewhere. A form
 * without edits loads the stored record and says so; a form with edits keeps them and offers to load the stored
 * record when a field differs from what the form was read from. When no field differs, the form's edits still
 * apply to the stored record, which becomes the version the form was read from.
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
    try {
      const stored = await opts.readStored()
      if (disposed || stored === null || stored.updatedAt === opts.loadedUpdatedAt() || !opts.enabled()) return
      if (!opts.dirty()) {
        opts.apply(stored)
        change.value = { at: stored.updatedAt, author: null, reloaded: true }
      } else if (differs(stored)) {
        change.value = { at: stored.updatedAt, author: null, reloaded: false }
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

  async function notice(at: number): Promise<void> {
    change.value = { at, author: null, reloaded: false }
    try {
      const author = await opts.author()
      if (!disposed && change.value?.at === at) change.value = { ...change.value, author }
    } catch {
      return
    }
  }

  async function reload(): Promise<void> {
    if (!opts.confirmDiscard()) return
    change.value = null
    await opts.reload()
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
