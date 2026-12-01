import { ref } from 'vue'
import type { Ref } from 'vue'

/**
 * Wraps a dialog's submit so a second call while the first one is still running, or while `busy`
 * is set, does nothing. Needed because Enter in a field reaches the handler without the loading
 * button's `disabled`.
 */
export function useSubmitGuard(busy: Ref<boolean>) {
  const running = ref(false)
  return function guarded(run: () => Promise<void>): () => Promise<void> {
    return async () => {
      if (busy.value || running.value) return
      running.value = true
      try {
        await run()
      }
      finally {
        running.value = false
      }
    }
  }
}
