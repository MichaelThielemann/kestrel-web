import type { WritableComputedRef } from 'vue'
import { useStoredToggle } from './useStoredToggle'

/** The `localStorage` key that remembers, per browser, whether the page editor shows its preview on a phone. */
export const PAGE_PREVIEW_KEY = 'kestrel.pageEditor.preview'

/** Whether the page editor shows its preview on a phone: collapsed until opened, remembered in this browser, and kept for the page's lifetime where storage is unavailable. */
export function usePagePreviewPreference(): WritableComputedRef<boolean> {
  return useStoredToggle(PAGE_PREVIEW_KEY, false)
}
