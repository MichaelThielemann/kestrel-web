import type { Ref } from 'vue'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Keeps Tab inside `container` while `active` is true, moves the focus into it when it turns on and returns it to
 * the element that held it when it turns off.
 */
export function useKestrelFocusTrap(container: Ref<HTMLElement | null>, active: Ref<boolean>) {
  let origin: HTMLElement | null = null

  function focusables(): HTMLElement[] {
    return Array.from(container.value?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
      (el) => el.offsetParent !== null || el === document.activeElement,
    )
  }

  function onKeydown(event: KeyboardEvent) {
    if (!active.value || event.key !== 'Tab') return
    const items = focusables()
    const first = items[0]
    const last = items[items.length - 1]
    if (first === undefined || last === undefined) return
    if (event.shiftKey && (document.activeElement === first || !container.value?.contains(document.activeElement))) {
      event.preventDefault()
      last.focus()
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || !container.value?.contains(document.activeElement))
    ) {
      event.preventDefault()
      first.focus()
    }
  }

  const stop = watch(
    active,
    async (on) => {
      if (!import.meta.client) return
      if (on) {
        const current = document.activeElement
        origin = current instanceof HTMLElement ? current : null
        await nextTick()
        focusables()[0]?.focus()
        document.addEventListener('keydown', onKeydown)
      } else {
        document.removeEventListener('keydown', onKeydown)
        if (origin?.isConnected) origin.focus()
        origin = null
      }
    },
    { flush: 'post' },
  )

  onUnmounted(() => {
    stop()
    document.removeEventListener('keydown', onKeydown)
  })
}
