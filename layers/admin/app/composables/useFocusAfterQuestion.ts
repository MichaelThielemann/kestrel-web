import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { focusLost } from './useMediaKeyboard'

/**
 * Gives focus back to the field or button that had it before the view asked a question in a dialog, once the question
 * is gone, the view is idle and closing the dialog left focus nowhere. `overDialog` is for a view whose question can
 * lie over a dialog of its own: focus then goes back into that dialog. `fallback` gives the field or button that takes
 * focus where the one that had it is gone by then, even when something else in the view took it meanwhile.
 */
export function useFocusAfterQuestion(
  asked: () => boolean,
  busy: () => boolean,
  opts: { overDialog?: boolean; fallback?: () => HTMLElement | null } = {},
) {
  let origin: HTMLElement | null = null
  let pending = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function onFocusIn(event: Event) {
    const { target } = event
    if (pending || !(target instanceof HTMLElement) || target.closest('[role="menu"]')) return
    if (opts.overDialog ? asked() || target.matches('[role="dialog"]') : target.closest('[role="dialog"]')) return
    origin = target
  }
  function restore() {
    if (!pending || asked() || busy()) return
    pending = false
    if (origin?.isConnected === false) opts.fallback?.()?.focus()
    else if (focusLost()) origin?.focus()
  }

  watch(
    [asked, busy],
    ([open, working]) => {
      if (open) pending = true
      if (open || working || !pending) return
      void nextTick(() => {
        timer = setTimeout(restore, 0)
      })
    },
    { flush: 'post' },
  )

  onMounted(() => document.addEventListener('focusin', onFocusIn))
  onUnmounted(() => {
    document.removeEventListener('focusin', onFocusIn)
    clearTimeout(timer)
  })
}
