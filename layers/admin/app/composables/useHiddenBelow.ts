import { onUnmounted, ref, watch, type Ref } from 'vue'

/**
 * How many of the `selector` items inside the scroll box `target` end below its visible part; `0` when every item
 * shows. Counted again on scroll, when the box or one of its children changes size and when `track` changes.
 */
export function useHiddenBelow(target: Ref<HTMLElement | null>, selector: string, track: () => unknown): Ref<number> {
  const below = ref(0)
  let watched: HTMLElement | null = null
  let observer: ResizeObserver | null = null

  function measure(): void {
    const box = watched
    if (box === null) {
      below.value = 0
      return
    }
    const edge = box.scrollTop + box.clientHeight
    let count = 0
    for (const item of box.querySelectorAll<HTMLElement>(selector))
      if (item.offsetTop + item.offsetHeight > edge + 1) count += 1
    below.value = count
  }

  function observe(box: HTMLElement): void {
    observer?.disconnect()
    for (const element of [box, ...box.children]) observer?.observe(element)
  }

  function detach(): void {
    watched?.removeEventListener('scroll', measure)
    observer?.disconnect()
    observer = null
    watched = null
  }

  const stopTarget = watch(
    target,
    (box) => {
      detach()
      if (box !== null) {
        watched = box
        box.addEventListener('scroll', measure, { passive: true })
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(measure)
          observe(box)
        }
      }
      measure()
    },
    { flush: 'post', immediate: true },
  )
  const stopTrack = watch(
    track,
    () => {
      if (watched !== null) observe(watched)
      measure()
    },
    { flush: 'post' },
  )

  onUnmounted(() => {
    stopTarget()
    stopTrack()
    detach()
  })
  return below
}
