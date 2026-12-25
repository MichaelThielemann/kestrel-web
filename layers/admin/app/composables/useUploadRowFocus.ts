import { nextTick, watch, type Ref } from 'vue'

/**
 * Keeps the focus in a media field while its uploads change state. When the focused button of an upload row goes away,
 * the next button of that row gets the focus, or the first button of the field once the row itself is gone.
 */
export function useUploadRowFocus(field: Ref<HTMLElement | null>, states: () => string): void {
  watch(states, async () => {
    const row = document.activeElement?.closest('.media-upload-row')
    if (!row || !field.value?.contains(row)) return
    await nextTick()
    if (document.activeElement !== document.body) return
    const from = row.isConnected ? row : field.value
    from.querySelector<HTMLElement>('button')?.focus()
  }, { flush: 'pre' })
}
