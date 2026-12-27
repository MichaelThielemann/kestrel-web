import type { Ref } from 'vue'

export interface RailOverlayOptions {
  isPhone: Ref<boolean>
  routePath: Ref<string>
  collapsed: Ref<boolean>
  toggleCollapsed: () => void
  /** Whether the page asks for the rail to fold in by itself; the fold is never stored, and the toggle then widens the rail until the page or the width changes. */
  autoCollapse?: Ref<boolean>
}

export function useRailOverlay(options: RailOverlayOptions) {
  const { isPhone, routePath, collapsed, toggleCollapsed, autoCollapse } = options
  const railOpen = ref(false)
  const widened = ref(false)

  const railCollapsed = computed(() => {
    if (isPhone.value) return !railOpen.value
    if (autoCollapse?.value) return !widened.value
    return collapsed.value
  })

  function closeRailOverlay() {
    railOpen.value = false
  }

  function toggleRail() {
    if (isPhone.value) {
      railOpen.value = !railOpen.value
      return
    }
    if (autoCollapse?.value) {
      widened.value = !widened.value
      return
    }
    toggleCollapsed()
  }

  watch(isPhone, (phone) => {
    if (!phone) closeRailOverlay()
  })
  watch(routePath, () => {
    closeRailOverlay()
    widened.value = false
  })
  if (autoCollapse)
    watch(autoCollapse, () => {
      widened.value = false
    })

  let escapeListener: ((event: KeyboardEvent) => void) | null = null

  watch(railOpen, (open) => {
    if (!import.meta.client) return
    if (open && !escapeListener) {
      escapeListener = (event: KeyboardEvent) => {
        if (event.key === 'Escape') closeRailOverlay()
      }
      window.addEventListener('keydown', escapeListener)
    } else if (!open && escapeListener) {
      window.removeEventListener('keydown', escapeListener)
      escapeListener = null
    }
  })

  onUnmounted(() => {
    if (escapeListener) window.removeEventListener('keydown', escapeListener)
  })

  return { railOpen, railCollapsed, toggleRail, closeRailOverlay }
}
