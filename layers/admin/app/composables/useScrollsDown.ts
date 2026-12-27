import { onUnmounted, ref, watch, type Ref } from 'vue'

/** Whether the element's content is taller than its box, measured again whenever the box or one of its children resizes. */
export function useScrollsDown(target: Ref<HTMLElement | null>): Ref<boolean> {
  const scrolls = ref(false)
  let observer: ResizeObserver | null = null

  function release() {
    observer?.disconnect()
    observer = null
  }

  const stop = watch(
    target,
    (element) => {
      release()
      scrolls.value = false
      if (!element || typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver(() => {
        scrolls.value = element.scrollHeight > element.clientHeight
      })
      observer.observe(element)
      for (const child of element.children) observer.observe(child)
    },
    { flush: 'post' },
  )

  onUnmounted(() => {
    stop()
    release()
  })

  return scrolls
}
