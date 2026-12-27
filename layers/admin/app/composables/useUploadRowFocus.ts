import { nextTick, watch, type Ref } from 'vue'

/**
 * Keeps the focus in a media field while its uploads change state. When the focused button of an upload row goes away,
 * the button that sends the file again gets the focus, or the first one of that row, or the first button of the field once the row itself is gone.
 */
export function useUploadRowFocus(field: Ref<HTMLElement | null>, states: () => string): void {
  watch(
    states,
    async () => {
      const row = document.activeElement?.closest('.media-upload-row')
      if (!row || !field.value?.contains(row)) return
      await nextTick()
      if (document.activeElement !== document.body) return
      const from = row.isConnected ? row : field.value
      const next = row.isConnected ? row.querySelector<HTMLElement>('.media-upload-row__retry') : null
      ;(next ?? from.querySelector<HTMLElement>('button'))?.focus()
    },
    { flush: 'pre' },
  )
}
