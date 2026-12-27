import { computed, onUnmounted, shallowRef, watch, type Ref } from 'vue'

const LOAD_GRACE_MS = 1000

/** The preview frames of one source: a new one stays hidden until it is ready, over the one shown before. */
export function usePreviewFrames(src: Ref<string>) {
  const frames = shallowRef<{ id: number; src: string }[]>([])
  const shownId = shallowRef(0)
  let count = 0
  let grace: ReturnType<typeof setTimeout> | undefined

  const newest = () => frames.value.at(-1)?.id

  function reload(): void {
    clearTimeout(grace)
    const shown = frames.value.find((frame) => frame.id === shownId.value)
    const next = src.value ? { id: ++count, src: src.value } : null
    if (!shown) shownId.value = 0
    frames.value = next ? (shown ? [shown, next] : [next]) : []
  }

  function reveal(id: number): void {
    if (id !== newest()) return
    clearTimeout(grace)
    shownId.value = id
    frames.value = frames.value.slice(-1)
  }

  function loaded(id: number): void {
    if (id !== newest() || id === shownId.value) return
    clearTimeout(grace)
    grace = setTimeout(() => reveal(id), LOAD_GRACE_MS)
  }

  watch(src, reload, { immediate: true })
  onUnmounted(() => clearTimeout(grace))

  return {
    frames,
    shownId,
    busy: computed(() => frames.value.length > 0 && newest() !== shownId.value),
    reload,
    reveal,
    loaded,
  }
}
