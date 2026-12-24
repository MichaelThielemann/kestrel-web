import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'

export function useRailCollapsed() {
  const collapsed = usePreferenceCookie<boolean>('kestrel-rail-collapsed', {
    default: () => false,
    read: (stored) => stored === true || stored === 1,
  })

  function toggle() {
    collapsed.value = !collapsed.value
  }

  return { collapsed, toggle }
}
