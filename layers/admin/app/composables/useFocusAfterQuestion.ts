import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { focusLost } from './useMediaKeyboard'

/**
 * Gives focus back to the field or button that had it before the view asked a question in a dialog, once the question
 * is gone, the view is idle and closing the dialog left focus nowhere. `overDialog` is for a view whose question can
 * lie over a dialog of its own: focus then goes back into that dialog.
 */
export function useFocusAfterQuestion(asked: () => boolean, busy: () => boolean, opts: { overDialog?: boolean } = {}) {
  let origin: HTMLElement | null = null
  let pending = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function onFocusIn(event: Event) {
    const { target } = event
    if (!(target instanceof HTMLElement) || target.closest('[role="menu"]')) return
    if (opts.overDialog ? asked() || target.matches('[role="dialog"]') : target.closest('[role="dialog"]')) return
    origin = target
  }
  function restore() {
    if (focusLost()) origin?.focus()
  }

  watch([asked, busy], ([open, working]) => {
    if (open) pending = true
    if (open || working || !pending) return
    pending = false
    void nextTick(() => { timer = setTimeout(restore, 0) })
  }, { flush: 'post' })

  onMounted(() => document.addEventListener('focusin', onFocusIn))
  onUnmounted(() => {
    document.removeEventListener('focusin', onFocusIn)
    clearTimeout(timer)
  })
}
