import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'
import { clampRailWidth } from '#kestrel-admin/utils/rail'

/** The width the user gave the admin rail, remembered in this browser; `null` while the theme's width applies. */
export function useRailWidth() {
  const stored = usePreferenceCookie<number | null>('kestrel-rail-width', { default: () => null })
  const width = computed(() => (Number.isFinite(stored.value) ? clampRailWidth(Number(stored.value)) : null))

  function setWidth(px: number) {
    stored.value = clampRailWidth(px)
  }

  function resetWidth() {
    stored.value = null
  }

  return { width, setWidth, resetWidth }
}
