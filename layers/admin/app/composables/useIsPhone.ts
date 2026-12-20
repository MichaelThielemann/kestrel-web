import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'

export const PHONE_BREAKPOINT_PX = 640

/** Width from which the editor head has room for the full save time and the named presence line. */
export const WIDE_HEAD_PX = 1600

export function phoneMediaQuery(breakpointPx: number = PHONE_BREAKPOINT_PX): string {
  return `(max-width: ${breakpointPx}px)`
}

export function useIsPhone() {
  return useMediaQuery(phoneMediaQuery())
}
