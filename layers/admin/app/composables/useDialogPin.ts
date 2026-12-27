import { onUnmounted, watch } from 'vue'

const MARGIN = 16
const SETTLE_MS = 400

/**
 * Holds the lower edge of a vertically centred dialog where it is once the person presses one of its footer buttons or
 * sends its form with Enter, so content that comes or goes above the buttons does not move them. The dialog is centred
 * again once the pointer or key is released and it has settled smaller than at that press, or the window was resized.
 */
export function useDialogPin(open: () => boolean, enabled: () => boolean): (event: Event) => void {
  let element: HTMLElement | null = null
  let observer: ResizeObserver | null = null
  let bottom = 0
  let height = 0
  let pressed = false
  let resized = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function release(): void {
    clearTimeout(timer)
    observer?.disconnect()
    observer = null
    element?.style.removeProperty('top')
    element?.removeAttribute('data-pinned')
    element = null
    pressed = false
    resized = false
    if (!import.meta.client) return
    window.removeEventListener('resize', onResize)
    window.removeEventListener('pointerup', lift, true)
    window.removeEventListener('pointercancel', lift, true)
    window.removeEventListener('keyup', lift, true)
  }

  function settle(): void {
    clearTimeout(timer)
    if (!element || pressed || (!resized && element.offsetHeight >= height)) return
    timer = setTimeout(() => {
      if (element?.querySelector('[aria-busy="true"]')) settle()
      else release()
    }, SETTLE_MS)
  }

  function lift(): void {
    pressed = false
    settle()
  }

  function onResize(): void {
    if (pressed) resized = true
    else release()
  }

  function hold(): void {
    if (!element) return
    element.style.top = `${Math.max(MARGIN, Math.round(bottom - element.offsetHeight))}px`
    element.setAttribute('data-pinned', '')
    settle()
  }

  function confirms(event: Event): boolean {
    const origin = event.target
    if (!(origin instanceof Element)) return false
    const inFooter = origin.closest('.ui-dialog__footer') !== null
    if (!(event instanceof KeyboardEvent)) return inFooter
    return (
      (event.key === 'Enter' && (inFooter || origin instanceof HTMLInputElement)) || (event.key === ' ' && inFooter)
    )
  }

  function pin(event: Event): void {
    const target = event.currentTarget
    if (!enabled() || !(target instanceof HTMLElement) || typeof ResizeObserver === 'undefined') return
    const confirmed = confirms(event)
    if (!element) {
      if (!confirmed) return
      element = target
      bottom = target.getBoundingClientRect().bottom
      observer = new ResizeObserver(hold)
      observer.observe(target)
      window.addEventListener('resize', onResize)
      window.addEventListener('pointerup', lift, true)
      window.addEventListener('pointercancel', lift, true)
      window.addEventListener('keyup', lift, true)
    }
    if (confirmed) height = element.offsetHeight
    pressed = true
    clearTimeout(timer)
  }

  const stop = watch(open, (value) => {
    if (!value) release()
  })
  onUnmounted(() => {
    stop()
    release()
  })

  return pin
}
