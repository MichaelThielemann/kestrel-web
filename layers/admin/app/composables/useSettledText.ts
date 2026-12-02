import { onUnmounted, ref, watch, type Ref } from 'vue'

/** The text of `source` once it has stayed the same for `delay` milliseconds, for a live region that should not announce every keystroke. */
export function useSettledText(source: () => string, delay = 600): Ref<string> {
  const settled = ref(source())
  let timer: ReturnType<typeof setTimeout> | null = null
  const stop = watch(source, (text) => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      settled.value = text
    }, delay)
  })
  onUnmounted(() => {
    stop()
    if (timer !== null) clearTimeout(timer)
    timer = null
  })
  return settled
}
