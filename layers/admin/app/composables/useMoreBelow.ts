import { onUnmounted, ref, watch, type Ref } from 'vue'

/**
 * Whether the scrolling element `target` holds more below what it shows. `scroll-fade` of
 * `assets/scss/_scroll-fade.scss` paints the hint from the `data-more` attribute bound to it.
 */
export function useMoreBelow(target: Readonly<Ref<HTMLElement | null>>): Ref<boolean> {
  const more = ref(false)
  let detach: (() => void) | null = null

  function attach(el: HTMLElement): () => void {
    const measure = () => { more.value = el.scrollHeight - el.scrollTop - el.clientHeight > 1 }
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    const watchSizes = () => {
      sizes?.disconnect()
      for (const node of [el, ...el.children]) sizes?.observe(node)
      measure()
    }
    const changes = typeof MutationObserver === 'undefined' ? null : new MutationObserver(watchSizes)
    changes?.observe(el, { childList: true, subtree: true, characterData: true })
    el.addEventListener('scroll', measure, { passive: true })
    let pressed = false
    const press = () => { pressed = true }
    const release = () => { pressed = false }
    const reveal = ({ target }: FocusEvent) => {
      if (pressed || !more.value || !(target instanceof HTMLElement) || target === el) return
      const frame = el.getBoundingClientRect()
      const field = target.getBoundingClientRect()
      const fade = Number.parseFloat(getComputedStyle(el).scrollPaddingBottom) || 0
      if (field.bottom > frame.bottom - fade && field.height < frame.height - fade) target.scrollIntoView({ block: 'nearest' })
    }
    el.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    el.addEventListener('focusin', reveal)
    watchSizes()
    return () => {
      sizes?.disconnect()
      changes?.disconnect()
      el.removeEventListener('scroll', measure)
      el.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      el.removeEventListener('focusin', reveal)
    }
  }

  const stop = watch(target, (el) => {
    detach?.()
    detach = el === null ? null : attach(el)
    if (el === null) more.value = false
  }, { flush: 'post', immediate: true })
  onUnmounted(() => {
    stop()
    detach?.()
    detach = null
  })

  return more
}
