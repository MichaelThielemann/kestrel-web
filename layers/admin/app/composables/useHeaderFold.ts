import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { overflows } from '../utils/row-fit'

/** The number of steps the record header can give way in, from nothing folded to the tightest form. */
export const FOLD_STEPS = 11

const TIGHT_STEP = 8

/** Which room a record header's actions have: beside the title, a row of their own, or one that wraps by itself. */
export type FoldRoom = 'beside' | 'own' | 'wraps'

const px = (value: string): number => Number.parseFloat(value) || 0

function widthOf(bar: Element, selector: string): number {
  return bar.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0
}

function roomFor(bar: HTMLElement, room: FoldRoom): number {
  const style = getComputedStyle(bar)
  const text = bar.querySelector<HTMLElement>('.record-title__text')
  const title = bar.querySelector<HTMLElement>('.record-title')
  const titleGap = title ? px(getComputedStyle(title).columnGap) : 0
  const sep = bar.querySelector<HTMLElement>('.record-title__sep')
  const separated = sep && getComputedStyle(sep).position !== 'absolute' ? sep.offsetWidth + titleGap : 0
  const head = widthOf(bar, '.record-title__back') + separated + (text ? px(getComputedStyle(text).minWidth) : 0) + titleGap
  const end = bar.querySelector<HTMLElement>('.admin-bar__end')
  const endGap = end ? px(getComputedStyle(end).columnGap) : 0
  const line = widthOf(bar, '.admin-bar__divider')
  const whole = bar.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - widthOf(bar, '.admin-bar__tools') - endGap - (line > 0 ? line + endGap : 0)
  return room === 'own' ? whole : whole - head - px(style.columnGap)
}

/**
 * The fold step of a record header: the lowest one from `floor` up at which the actions, at their natural width, fit
 * their `room`; `floor` itself where the row wraps. Beside the title, the bar first carries `data-short-back`, for which the way back
 * to the list is an arrow without its text. The bar carries `data-tight` from step 8 on, and focus on an
 * element that folds away, or leaves the header when `floor` or `room` changes, moves to the menu trigger. The step is
 * chosen with a `brief` status and the same place for the presence slot whoever is on the page, so neither the age of a
 * save nor an arrival ever folds an action. `brief` stays set where the longer status does not fit; where the slot then
 * does not fit with its names, `data-presence="compact"` on the bar holds it at the count, for which the title gives way.
 */
export function useHeaderFold(root: Ref<HTMLElement | null>, floor: Ref<number>, room: Ref<FoldRoom>) {
  const level = ref(floor.value)
  const brief = ref(false)
  let observer: ResizeObserver | null = null
  let running = false
  let again = false
  let disposed = false

  function barOf(): HTMLElement | null {
    return root.value?.closest<HTMLElement>('.admin-bar') ?? null
  }

  async function apply(step: number): Promise<void> {
    level.value = step
    barOf()?.toggleAttribute('data-tight', step >= TIGHT_STEP)
    await nextTick()
  }

  function fits(): boolean {
    const bar = barOf()
    if (!root.value || !bar || bar.clientWidth === 0) return true
    return !overflows(root.value.scrollWidth, roomFor(bar, room.value))
  }

  let held = false

  const menuTrigger = (): HTMLElement | null | undefined => root.value?.querySelector<HTMLElement>('.record-actions__more, .record-actions__more-phone, .record-actions__menu-phone > button')

  function focusMenuIfHidden(): void {
    const active = document.activeElement
    const gone = held && (active === null || active === document.body)
    held = false
    if (gone) {
      menuTrigger()?.focus()
      return
    }
    if (!(active instanceof HTMLElement) || !root.value?.contains(active)) return
    for (let el: HTMLElement | null = active; el && el !== root.value; el = el.parentElement) {
      if (getComputedStyle(el).display === 'none') {
        menuTrigger()?.focus()
        return
      }
    }
  }

  async function setBrief(on: boolean): Promise<void> {
    brief.value = on
    await nextTick()
  }

  async function measure(): Promise<void> {
    let step = floor.value
    const bounded = room.value !== 'wraps'
    brief.value = bounded
    barOf()?.removeAttribute('data-short-back')
    barOf()?.setAttribute('data-presence', room.value === 'own' ? 'own' : 'measure')
    await apply(step)
    if (room.value === 'beside' && !fits()) barOf()?.setAttribute('data-short-back', '')
    while (bounded && !fits() && step < FOLD_STEPS) await apply(++step)
    await setBrief(false)
    if (bounded && !fits()) await setBrief(true)
    barOf()?.removeAttribute('data-presence')
    if (bounded && !fits()) barOf()?.setAttribute('data-presence', 'compact')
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

  const stopHold = watch([floor, room], () => {
    held = root.value?.contains(document.activeElement) === true
  }, { flush: 'sync' })
  const stop = watch([floor, room, root], () => { void fit() }, { flush: 'post' })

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
    stopHold()
    stop()
    observer?.disconnect()
    observer = null
  })

  return { level, brief }
}
