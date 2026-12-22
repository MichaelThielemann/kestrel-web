import { onUnmounted, watch } from 'vue'

const MARGIN = 16

/**
 * Holds the lower edge of a vertically centred dialog where it is once the person presses one of its footer buttons or
 * sends its form with Enter, so content that comes or goes above the buttons does not move them; a window resize
 * centres it again.
 */
export function useDialogPin(open: () => boolean, enabled: () => boolean): (event: Event) => void {
  let element: HTMLElement | null = null
  let observer: ResizeObserver | null = null
  let bottom = 0

  function release(): void {
    observer?.disconnect()
    observer = null
    element?.style.removeProperty('top')
    element?.style.removeProperty('transform')
    element = null
    if (import.meta.client) window.removeEventListener('resize', release)
  }

  function hold(): void {
    if (!element) return
    element.style.top = `${Math.max(MARGIN, bottom - element.offsetHeight)}px`
    element.style.transform = 'translateX(-50%)'
  }

  function confirms(event: Event): boolean {
    const origin = event.target
    if (!(origin instanceof Element)) return false
    if (event instanceof KeyboardEvent && event.key === 'Enter' && origin instanceof HTMLInputElement) return true
    return origin.closest('.ui-dialog__footer') !== null
  }

  function pin(event: Event): void {
    const target = event.currentTarget
    if (element || !enabled() || !confirms(event) || !(target instanceof HTMLElement) || typeof ResizeObserver === 'undefined') return
    element = target
    bottom = target.getBoundingClientRect().bottom
    observer = new ResizeObserver(hold)
    observer.observe(target)
    window.addEventListener('resize', release)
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
