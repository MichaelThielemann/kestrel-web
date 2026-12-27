import { onUnmounted, watch, type Ref } from 'vue'
import { focusLost } from './useMediaKeyboard'

/** Holds focus on the dialog while its focused control is disabled and gives it back once the control is enabled again, or moves it to the first enabled footer button when a footer button that had it is gone. */
export function useDialogRefocus(body: Ref<HTMLElement | null>) {
  let observer: MutationObserver | null = null
  let held: HTMLElement | null = null
  let footer = false
  let blocked = false
  let content: HTMLElement | null = null

  function onFocusIn(event: Event) {
    if (!(event.target instanceof HTMLElement) || event.target === content) return
    held = event.target
    footer = held.closest('.ui-dialog__footer') !== null
    blocked = false
  }

  function refocus() {
    if (!held) return
    if (held.isConnected && held.matches(':disabled')) {
      blocked = true
      if (document.activeElement === held || focusLost()) content?.focus({ preventScroll: true })
      return
    }
    const gone = !held.isConnected
    const parked = focusLost() || (blocked && document.activeElement === content)
    if (!parked || (gone ? !footer : !blocked)) return
    blocked = false
    const target = gone ? content?.querySelector<HTMLElement>('.ui-dialog__footer button:not(:disabled)') : held
    target?.focus()
  }

  function release() {
    observer?.disconnect()
    observer = null
    content?.removeEventListener('focusin', onFocusIn)
    content = null
    held = null
  }

  const stop = watch(
    body,
    (node) => {
      release()
      content = node?.closest<HTMLElement>('.ui-dialog__content') ?? null
      if (!content) return
      content.addEventListener('focusin', onFocusIn)
      observer = new MutationObserver(refocus)
      observer.observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
    },
    { immediate: true },
  )

  onUnmounted(() => {
    stop()
    release()
  })
}
