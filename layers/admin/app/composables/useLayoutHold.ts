import { computed, onMounted, onUnmounted } from 'vue'

const holders = () => useState('kestrel-layout-hold', () => 0)

/** While the calling component is mounted, nothing may put a row into the page or take one out by itself: its own controls would move under the pointer. */
export function useHoldLayout(): void {
  const count = holders()
  onMounted(() => {
    count.value += 1
  })
  onUnmounted(() => {
    count.value -= 1
  })
}

/** True while a component that called `useHoldLayout` is mounted. */
export function useLayoutHeld() {
  const count = holders()
  return computed(() => count.value > 0)
}
