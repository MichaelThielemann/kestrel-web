import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'
import { clampRailWidth, RAIL_WIDTH, railWidthLimit } from '#kestrel-admin/utils/rail'

/**
 * The width the user gave the admin rail, remembered in this browser; `null` while the theme's width applies.
 * `width` is the one to show: a narrow window limits it without changing what is remembered.
 */
export function useRailWidth() {
  const stored = usePreferenceCookie<number | null>('kestrel-rail-width', {
    default: () => null,
    read: (value) => (typeof value === 'number' ? value : undefined),
  })
  const viewport = ref(import.meta.client ? window.innerWidth : 0)
  const limit = computed(() => (viewport.value > 0 ? railWidthLimit(viewport.value) : RAIL_WIDTH.max))
  const width = computed(() => (stored.value === null ? null : Math.min(clampRailWidth(stored.value), limit.value)))

  function measure() {
    viewport.value = window.innerWidth
  }

  onMounted(() => {
    measure()
    window.addEventListener('resize', measure, { passive: true })
  })
  onUnmounted(() => window.removeEventListener('resize', measure))

  function setWidth(px: number) {
    stored.value = clampRailWidth(px)
  }

  return { width, limit, setWidth }
}
