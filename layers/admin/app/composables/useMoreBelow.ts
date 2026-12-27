import { onUnmounted, ref, watch, type Ref } from 'vue'

/**
 * Whether the scrolling element `target` holds more below what it shows. `scroll-fade` of
 * `assets/scss/_scroll-fade.scss` paints the hint from the `data-more` attribute bound to it. What gets the focus is
 * scrolled out from under it, a refused field with its message, also when that appears while the field has the focus.
 * `above`, when given, is kept at whether something lies above what it shows.
 */
export function useMoreBelow(target: Readonly<Ref<HTMLElement | null>>, above?: Ref<boolean>): Ref<boolean> {
  const more = ref(false)
  let detach: (() => void) | null = null

  function attach(el: HTMLElement): () => void {
    const measure = () => {
      more.value = el.scrollHeight - el.scrollTop - el.clientHeight > 1
      if (above) above.value = el.scrollTop > 1
    }
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    const watchSizes = () => {
      sizes?.disconnect()
      for (const node of [el, ...el.children]) sizes?.observe(node)
      measure()
    }
    el.addEventListener('scroll', measure, { passive: true })
    let pressed = false
    const press = () => {
      pressed = true
    }
    const release = () => {
      pressed = false
    }
    const refusedField = (control: Element) => control.closest('.ui-field[data-invalid]')
    const reveal = (control: EventTarget | null) => {
      if (pressed || !more.value || !(control instanceof HTMLElement) || control === el) return
      const frame = el.getBoundingClientRect()
      const fade = Number.parseFloat(getComputedStyle(el).scrollPaddingBottom) || 0
      const fits = (part: Element) => part.getBoundingClientRect().height < frame.height - fade
      const field = refusedField(control)
      const shown = field !== null && el.contains(field) && fits(field) ? field : control
      if (shown.getBoundingClientRect().bottom > frame.bottom - fade && fits(shown))
        shown.scrollIntoView({ block: 'nearest' })
    }
    const revealFocused = ({ target }: FocusEvent) => {
      reveal(target)
    }
    const changed = (records: MutationRecord[]) => {
      watchSizes()
      const focused = document.activeElement
      const field = focused !== null && el.contains(focused) ? refusedField(focused) : null
      if (field !== null && records.some(({ type, target }) => type === 'childList' && field.contains(target)))
        reveal(focused)
    }
    const changes = typeof MutationObserver === 'undefined' ? null : new MutationObserver(changed)
    changes?.observe(el, { childList: true, subtree: true, characterData: true })
    el.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    el.addEventListener('focusin', revealFocused)
    watchSizes()
    return () => {
      sizes?.disconnect()
      changes?.disconnect()
      el.removeEventListener('scroll', measure)
      el.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      el.removeEventListener('focusin', revealFocused)
    }
  }

  const stop = watch(
    target,
    (el) => {
      detach?.()
      detach = el === null ? null : attach(el)
      if (el !== null) return
      more.value = false
      if (above) above.value = false
    },
    { flush: 'post', immediate: true },
  )
  onUnmounted(() => {
    stop()
    detach?.()
    detach = null
  })

  return more
}
