import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { overflows } from '../utils/row-fit'

/** The number of steps the record header can give way in, from nothing folded to the tightest form. */
export const FOLD_STEPS = 9

const TIGHT_STEP = 8

const px = (value: string): number => Number.parseFloat(value) || 0

function widthOf(bar: Element, selector: string): number {
  return bar.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0
}

function roomFor(bar: HTMLElement): number {
  const style = getComputedStyle(bar)
  const text = bar.querySelector<HTMLElement>('.record-title__text')
  const title = bar.querySelector<HTMLElement>('.record-title')
  const titleGap = title ? px(getComputedStyle(title).columnGap) : 0
  const head = widthOf(bar, '.record-title__back') + widthOf(bar, '.record-title__sep') + (text ? px(getComputedStyle(text).minWidth) : 0) + 2 * titleGap
  const end = bar.querySelector<HTMLElement>('.admin-bar__end')
  const endGap = end ? px(getComputedStyle(end).columnGap) : 0
  return bar.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - head - px(style.columnGap) - widthOf(bar, '.admin-bar__tools') - endGap
}

/**
 * The fold step of a record header: the lowest one at which the actions, at their natural width, leave the title its
 * minimum beside them. `fixed` overrides the measurement while it is not `null`. The bar carries `data-tight` in the
 * last two steps, and focus on an element that folds away moves to the menu trigger.
 */
export function useHeaderFold(root: Ref<HTMLElement | null>, fixed: Ref<number | null>) {
  const level = ref(fixed.value ?? 0)
  let observer: ResizeObserver | null = null
  let running = false
  let again = false
  let disposed = false

  function barOf(): HTMLElement | null {
    return root.value?.closest<HTMLElement>('.admin-bar') ?? null
  }

  async function apply(step: number): Promise<void> {
    level.value = step
    barOf()?.toggleAttribute('data-tight', step >= TIGHT_STEP && fixed.value === null)
    await nextTick()
  }

  function fits(): boolean {
    const bar = barOf()
    if (!root.value || !bar || bar.clientWidth === 0) return true
    return !overflows(root.value.scrollWidth, roomFor(bar))
  }

  function focusMenuIfHidden(): void {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !root.value?.contains(active)) return
    for (let el: HTMLElement | null = active; el && el !== root.value; el = el.parentElement) {
      if (getComputedStyle(el).display === 'none') {
        root.value.querySelector<HTMLElement>('.record-actions__more')?.focus()
        return
      }
    }
  }

  async function measure(): Promise<void> {
    if (fixed.value !== null) return apply(fixed.value)
    let step = 0
    await apply(step)
    while (!fits() && step < FOLD_STEPS) await apply(++step)
  }

  async function fit(): Promise<void> {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        again = false
        await measure()
        if (!disposed) focusMenuIfHidden()
      } while (again && !disposed)
    }
    finally {
      running = false
    }
  }

  const stop = watch([fixed, root], () => { void fit() }, { flush: 'post' })

  onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => { void fit() })
      for (const el of [barOf(), root.value]) if (el) observer.observe(el)
    }
    void fit()
    void document.fonts?.ready.then(() => {
      if (!disposed) void fit()
    })
  })

  onUnmounted(() => {
    disposed = true
    stop()
    observer?.disconnect()
    observer = null
  })

  return { level }
}
