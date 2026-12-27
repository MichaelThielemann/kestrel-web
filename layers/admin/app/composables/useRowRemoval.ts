import { onUnmounted, watch } from 'vue'
import { createRemovedRows } from '../utils/removed-rows'
import { useT } from './useT'
import { useToast } from './useToast'

const UNDO_MS = 8000

export interface UseRowRemovalOptions {
  keys: () => readonly number[]
  /** A change that makes putting a removed row back wrong, such as another language or a step of the form's history. */
  stale: () => unknown
  /** The list takes no further row. */
  full: () => boolean
}

/** The toast that names a removed row and, while the list has room, offers to put it back in its old place. */
export function useRowRemoval(opts: UseRowRemovalOptions) {
  const { t } = useT()
  const toast = useToast()
  const pending = new Set<number>()
  const removed = createRemovedRows()

  function forget() {
    for (const id of pending) toast.dismiss(id)
    pending.clear()
    removed.clear()
  }
  watch(opts.stale, forget)
  watch(opts.full, (full) => {
    if (full) forget()
  })
  onUnmounted(forget)

  function offer(
    index: number,
    message: (remaining: number) => string,
    remove: () => void,
    restore: (at: number) => void,
  ) {
    const key = opts.keys()[index]!
    removed.remove(opts.keys(), index)
    remove()
    const id = toast.push('success', message(opts.keys().length), {
      timeout: UNDO_MS,
      ...(opts.full()
        ? {}
        : { action: { label: t('history.undo'), run: () => restore(removed.restore(opts.keys(), key)) } }),
      onClose: () => {
        pending.delete(id)
      },
    })
    pending.add(id)
  }

  return { offer }
}
