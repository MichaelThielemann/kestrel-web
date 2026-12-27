import { onUnmounted, shallowRef, watch, type ShallowRef } from 'vue'

const FIELDS = 'input, textarea, select, [contenteditable="true"]'

/** Keeps `box` at its height when `source` changes while a field outside it is typed in, so the field stays where it is until it is left. */
export function useHeldHeight(box: Readonly<ShallowRef<HTMLElement | null>>, source: () => unknown) {
  const held = shallowRef<string>()
  const listening: (() => void)[] = []

  function listen(target: EventTarget, type: string, listener: () => void): void {
    target.addEventListener(type, listener, true)
    listening.push(() => target.removeEventListener(type, listener, true))
  }

  function free(): void {
    listening.splice(0).forEach((stop) => stop())
    held.value = undefined
  }

  watch(
    source,
    () => {
      const element = box.value
      const field = import.meta.client ? document.activeElement : null
      if (!element || !field?.matches(FIELDS) || element.contains(field)) return
      const height = element.offsetHeight
      free()
      if (!height) return
      held.value = `${height}px`
      let pressed = false
      let left = false
      listen(window, 'pointerdown', () => {
        pressed = true
      })
      listen(window, 'pointerup', () => {
        pressed = false
        if (left) setTimeout(free)
      })
      listen(field, 'focusout', () => {
        left = true
        if (!pressed) free()
      })
    },
    { flush: 'pre' },
  )

  onUnmounted(free)
  return held
}
