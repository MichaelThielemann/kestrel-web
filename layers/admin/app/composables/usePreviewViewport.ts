import { usePreferenceCookie } from '#kestrel-admin/composables/usePreferenceCookie'
import { computed } from 'vue'
import type { Dim } from '../utils/preview-viewport'

export interface PreviewViewport {
  w: Dim
  h: Dim
  /** Whether the page fills the width of the pane in place of `w` and `h`. */
  fit?: boolean
  /** Whether the editor chose the free size, which stays free when its dimensions equal a preset. */
  free?: boolean
}

const isDim = (value: unknown): value is Dim => value === 'auto' || (typeof value === 'number' && value > 0)

function storedViewport(stored: unknown): PreviewViewport | undefined {
  if (typeof stored !== 'object' || stored === null || !('w' in stored) || !('h' in stored)) return undefined
  if (!isDim(stored.w) || !isDim(stored.h)) return undefined
  return {
    w: stored.w,
    h: stored.h,
    ...('fit' in stored && typeof stored.fit === 'boolean' ? { fit: stored.fit } : {}),
    ...('free' in stored && typeof stored.free === 'boolean' ? { free: stored.free } : {}),
  }
}

/** The preview size kept in a cookie: either fitting the pane width or the width and height the editor picked. Setting either dimension leaves the fit; a stored size without `fit` fits when it is the desktop width at auto height. */
export function usePreviewViewport(desktopWidth: number) {
  const state = usePreferenceCookie<PreviewViewport>('kestrel-preview-viewport', {
    default: () => ({ w: desktopWidth, h: 'auto', fit: true }),
    read: storedViewport,
  })

  const fit = computed({
    get: () => state.value.fit ?? (state.value.w === desktopWidth && state.value.h === 'auto'),
    set: (on: boolean) => {
      state.value = { ...state.value, fit: on }
    },
  })
  const free = computed({
    get: () => state.value.free === true,
    set: (on: boolean) => {
      state.value = { ...state.value, free: on }
    },
  })
  const width = computed({
    get: () => state.value.w,
    set: (v: Dim) => {
      state.value = { ...state.value, w: v, fit: false }
    },
  })
  const height = computed({
    get: () => state.value.h,
    set: (v: Dim) => {
      state.value = { ...state.value, h: v, fit: false }
    },
  })

  return { width, height, fit, free }
}
