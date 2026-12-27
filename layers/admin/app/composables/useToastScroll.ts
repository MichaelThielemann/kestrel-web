import { onUnmounted, watch, type Ref } from 'vue'
import { useScrollsDown } from '#kestrel-admin/composables/useScrollsDown'

const reveal = (toast: Element | null | undefined): void => {
  if (toast && typeof toast.scrollIntoView === 'function') toast.scrollIntoView({ block: 'nearest' })
}

/**
 * Scrolls the stack of toasts in `region`, which starts at its end: to the `newest` one when it comes, unless the focus
 * is inside, and to the whole toast a key moves the focus into. `scrolls` is whether the stack is higher than its box.
 */
export function useToastScroll(
  region: Ref<HTMLElement | null>,
  newest: () => number | undefined,
): { scrolls: Ref<boolean>; onFocusIn: (e: FocusEvent) => void } {
  const stop = watch(
    newest,
    (id) => {
      const box = region.value
      if (id === undefined || !box) return
      if (box.contains(document.activeElement)) reveal(document.activeElement?.closest('.ui-toast'))
      else box.scrollTop = 0
    },
    { flush: 'post' },
  )
  onUnmounted(stop)

  return {
    scrolls: useScrollsDown(region),
    onFocusIn({ target }) {
      if (target instanceof Element && target.matches(':focus-visible')) reveal(target.closest('.ui-toast'))
    },
  }
}
