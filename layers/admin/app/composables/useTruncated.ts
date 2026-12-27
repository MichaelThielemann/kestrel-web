import type { Ref } from 'vue'

/**
 * Tracks whether an element's text overflows its box, so a cut-off label can offer its full text elsewhere.
 * Re-measures on resize and whenever `text` changes. A visually hidden element does not count as cut off, unless
 * `hiddenCounts` says that it is hidden for want of room.
 */
export function useTruncated(
  el: Readonly<Ref<HTMLElement | null>>,
  text: () => string,
  hiddenCounts = false,
): Readonly<Ref<boolean>> {
  const truncated = ref(false)
  let observer: ResizeObserver | null = null

  function measure() {
    const node = el.value
    truncated.value = node !== null && node.clientWidth > (hiddenCounts ? 0 : 1) && node.scrollWidth > node.clientWidth
  }

  const stopText = watch(text, () => nextTick(measure))
  const stopEl = watch(el, (node) => {
    observer?.disconnect()
    if (node === null || typeof ResizeObserver === 'undefined') return
    observer ??= new ResizeObserver(measure)
    observer.observe(node)
    measure()
  })

  onMounted(measure)
  onUnmounted(() => {
    stopText()
    stopEl()
    observer?.disconnect()
    observer = null
  })

  return readonly(truncated)
}
