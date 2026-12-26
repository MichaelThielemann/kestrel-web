import { nextTick } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

/**
 * Takes away what a hint at a field offers to remove: runs `remove`, says through `say` that `name` is gone and, where
 * the button went with it, moves the focus to `next`.
 */
export function useHintRemoval(say: (message: string) => void) {
  const { t } = useT()
  return (name: string, remove: () => void, next: () => HTMLElement | null | undefined): void => {
    const held = document.activeElement
    remove()
    say(t('hint.removed', { name }))
    void nextTick(() => {
      if (held === document.body || held?.isConnected === false) next()?.focus()
    })
  }
}
