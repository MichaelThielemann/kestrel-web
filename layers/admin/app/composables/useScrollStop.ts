import { onUnmounted, ref, watch, type Ref } from 'vue'

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])'

/**
 * Whether a scrolling box needs a stop of its own in the tab order: its content overflows and holds nothing a
 * keyboard user could focus to scroll it. Measured again whenever the box or its content changes.
 */
export function useScrollStop(target: Ref<HTMLElement | null>): Ref<boolean> {
  const needed = ref(false)
  let resize: ResizeObserver | null = null
  let mutation: MutationObserver | null = null

  function disconnect() {
    resize?.disconnect()
    mutation?.disconnect()
    resize = null
    mutation = null
  }

  function measure(element: HTMLElement) {
    needed.value = element.scrollHeight > element.clientHeight && element.querySelector(FOCUSABLE) === null
  }

  const stop = watch(
    target,
    (element) => {
      disconnect()
      if (!import.meta.client || !element || typeof ResizeObserver === 'undefined') {
        needed.value = false
        return
      }
      const run = () => measure(element)
      resize = new ResizeObserver(run)
      resize.observe(element)
      mutation = new MutationObserver(run)
      mutation.observe(element, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled', 'tabindex', 'href', 'type', 'hidden'],
        characterData: true,
      })
      run()
    },
    { flush: 'post' },
  )

  onUnmounted(() => {
    stop()
    disconnect()
  })

  return needed
}
