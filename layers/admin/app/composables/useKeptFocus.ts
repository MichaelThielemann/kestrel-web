import { nextTick, watch, type WatchSource } from 'vue'

/**
 * Keeps the focus on an element that a re-render moves in the document: a browser blurs a node it inserts again, so
 * the element focused when `order` changes is focused once more after the new order is in place.
 */
export function useKeptFocus(order: WatchSource | WatchSource[]): void {
  watch(
    order,
    () => {
      const held = document.activeElement
      if (!(held instanceof HTMLElement) || held === document.body) return
      void nextTick(() => {
        if (held.isConnected && document.activeElement === document.body) held.focus({ preventScroll: true })
      })
    },
    { flush: 'pre' },
  )
}
