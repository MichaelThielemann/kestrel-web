import { computed, nextTick, onUnmounted, ref, watch, type Ref, type ShallowRef } from 'vue'
import type { Editor } from '@tiptap/vue-3'

/** What the rich text toolbar exposes about its link panels. */
export interface PanelHandle {
  panelOpen: boolean
  closePanels: () => void
}

/**
 * Full screen state of a rich text editor, whose frame moves into the dialog's `host` element while `teleported`.
 * ProseMirror prevents the default of every Escape it sees, so the dialog's own Escape handling never runs while the
 * editor has focus; `onHostEscape` takes over there, `onFullscreenEscape` covers the rest of the dialog.
 */
export function useRichtextFullscreen(
  root: Ref<HTMLElement | null>,
  toolbar: Ref<PanelHandle | null>,
  editor: ShallowRef<Editor | undefined>,
) {
  const fullscreen = ref(false)
  const host = ref<HTMLElement | null>(null)
  const insideDialog = ref(false)
  const heldHeight = ref<number | null>(null)
  const teleported = computed(() => fullscreen.value && host.value !== null)

  function toggleFullscreen() {
    if (!fullscreen.value) {
      insideDialog.value = root.value?.closest('.ui-dialog__content') != null
      heldHeight.value = root.value?.offsetHeight ?? null
    }
    fullscreen.value = !fullscreen.value
  }

  async function leaveFullscreen(): Promise<void> {
    if (!fullscreen.value) return
    fullscreen.value = false
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  function onFullscreenEscape(event: KeyboardEvent) {
    if (!toolbar.value?.panelOpen) return
    event.preventDefault()
    toolbar.value.closePanels()
  }

  function onHostEscape(event: KeyboardEvent) {
    const target = event.target
    if (event.isComposing || (target instanceof HTMLElement && target.getAttribute('aria-expanded') === 'true')) return
    event.preventDefault()
    if (toolbar.value?.panelOpen) {
      toolbar.value.closePanels()
      editor.value?.commands.focus(null, { scrollIntoView: false })
    } else fullscreen.value = false
  }

  const stop = watch(
    teleported,
    async () => {
      await nextTick()
      if (teleported.value) editor.value?.commands.focus(null, { scrollIntoView: false })
      else root.value?.querySelector<HTMLElement>('[data-rt-fullscreen]')?.focus()
    },
    { flush: 'post' },
  )
  onUnmounted(stop)

  return {
    fullscreen,
    host,
    insideDialog,
    heldHeight,
    teleported,
    toggleFullscreen,
    leaveFullscreen,
    onFullscreenEscape,
    onHostEscape,
  }
}
