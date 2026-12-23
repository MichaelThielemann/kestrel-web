import { onUnmounted, watch } from 'vue'
import { useT } from './useT'
import { useToast } from './useToast'

const UNDO_MS = 8000

export interface UseRowRemovalOptions {
  /** A change that makes putting a removed row back wrong, such as another language or a step of the form's history. */
  stale: () => unknown
}

/** The toast that names a removed row and offers to put it back. */
export function useRowRemoval(opts: UseRowRemovalOptions) {
  const { t } = useT()
  const toast = useToast()
  const pending = new Set<number>()

  function forget() {
    for (const id of pending) toast.dismiss(id)
    pending.clear()
  }
  watch(opts.stale, forget)
  onUnmounted(forget)

  function offer(message: string, restore: () => void) {
    const id = toast.push('success', message, {
      timeout: UNDO_MS,
      action: { label: t('history.undo'), run: restore },
      onClose: () => { pending.delete(id) },
    })
    pending.add(id)
  }

  return { offer }
}
