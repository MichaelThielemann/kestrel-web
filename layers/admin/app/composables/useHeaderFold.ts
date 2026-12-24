import { nextTick, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import { overflows } from '../utils/row-fit'

/** The number of steps the record header can give way in, from nothing folded to the tightest form. */
export const FOLD_STEPS = 11

const TIGHT_STEP = 8

const TITLE_STEPS = 5
const TITLE_CAP_REM = 16

/** Which room a record header's actions have: beside the title, or one that wraps by itself. */
export type FoldRoom = 'beside' | 'wraps'

const px = (value: string): number => Number.parseFloat(value) || 0

function widthOf(bar: Element, selector: string): number {
  return bar.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0
}

function roomFor(bar: HTMLElement, titleWidth: number): number {
  const style = getComputedStyle(bar)
  const text = bar.querySelector<HTMLElement>('.record-title__text')
  const kept = Math.min(titleWidth, TITLE_CAP_REM * (px(getComputedStyle(document.documentElement).fontSize) || 16))
  const title = bar.querySelector<HTMLElement>('.record-title')
  const titleGap = title ? px(getComputedStyle(title).columnGap) : 0
  const sep = bar.querySelector<HTMLElement>('.record-title__sep')
  const separated = sep && getComputedStyle(sep).position !== 'absolute' ? sep.offsetWidth + titleGap : 0
  const head = widthOf(bar, '.record-title__back') + separated + Math.max(text ? px(getComputedStyle(text).minWidth) : 0, kept) + titleGap
  const end = bar.querySelector<HTMLElement>('.admin-bar__end')
  const endGap = end ? px(getComputedStyle(end).columnGap) : 0
  const line = widthOf(bar, '.admin-bar__divider')
  const whole = bar.clientWidth - px(style.paddingLeft) - px(style.paddingRight) - widthOf(bar, '.admin-bar__tools') - endGap - (line > 0 ? line + endGap : 0)
  return whole - head - px(style.columnGap)
}

function reservedWidth(root: HTMLElement): number {
  const slot = root.querySelector<HTMLElement>('.editor-status-copy--empty')
  if (!slot?.parentElement || getComputedStyle(slot).position !== 'absolute') return 0
  return slot.offsetWidth + px(getComputedStyle(slot.parentElement).columnGap)
}

function hideSeparatorsBeforeAWrap(root: HTMLElement): void {
  for (const separator of root.querySelectorAll<HTMLElement>('.record-actions__sep')) {
    const next = separator.nextElementSibling
    separator.toggleAttribute('data-dangling', next !== null && next.getBoundingClientRect().top >= separator.getBoundingClientRect().bottom)
  }
}

/**
 * The fold step of a record header: the lowest one from `floor` up at which the actions, at their natural width, fit
 * their `room`; `floor` itself where the row wraps. Beside the title, the bar first carries `data-short-back`, for which the way back
 * to the list is an arrow without its text. The bar carries `data-tight` from step 8 on, and focus on an
 * element that folds away, or leaves the header when `floor` or `room` changes, moves to the menu trigger. While
 * `open` is true, as for an open menu whose entries follow the fold, nothing is measured; it happens once it is false.
 * The first five steps make room for the whole title, up to 16rem of it; while `unsaved` is true the title is being
 * typed, and the width it had before stays reserved.
 */
export function useHeaderFold(root: Ref<HTMLElement | null>, floor: Ref<number>, room: Ref<FoldRoom>, open?: Ref<boolean>, unsaved?: Ref<boolean>) {
  const level = ref(floor.value)
  let observer: ResizeObserver | null = null
  let running = false
  let again = false
  let disposed = false
  let postponed = false
  let titleWidth: number | null = null
  let titleObserver: MutationObserver | null = null

  function barOf(): HTMLElement | null {
    return root.value?.closest<HTMLElement>('.admin-bar') ?? null
  }

  async function apply(step: number): Promise<void> {
    level.value = step
    barOf()?.toggleAttribute('data-tight', step >= TIGHT_STEP)
    await nextTick()
  }

  function titleReserve(bar: HTMLElement): number {
    if (titleWidth === null || unsaved?.value !== true) titleWidth = bar.querySelector<HTMLElement>('.record-title__heading')?.scrollWidth ?? 0
    return level.value < TITLE_STEPS ? titleWidth : 0
  }

  function fits(): boolean {
    const bar = barOf()
    if (!root.value || !bar || bar.clientWidth === 0) return true
    return !overflows(root.value.scrollWidth + reservedWidth(root.value), roomFor(bar, titleReserve(bar)))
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

  async function measure(): Promise<void> {
    let step = floor.value
    const bounded = room.value !== 'wraps'
    barOf()?.removeAttribute('data-short-back')
    await apply(step)
    if (room.value === 'beside' && !fits()) barOf()?.setAttribute('data-short-back', '')
    while (bounded && !fits() && step < FOLD_STEPS) await apply(++step)
  }

  async function fit(): Promise<void> {
    if (open?.value) {
      postponed = true
      return
    }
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
        if (!disposed && root.value) hideSeparatorsBeforeAWrap(root.value)
      } while (again && !disposed)
    }
    finally {
      running = false
    }
  }

  const stopResume = open === undefined ? undefined : watch(open, (now) => {
    if (now || !postponed) return
    postponed = false
    void fit()
  }, { flush: 'post' })
  const stopSaved = unsaved === undefined ? undefined : watch(unsaved, (now) => { if (!now) void fit() }, { flush: 'post' })
  const stopHold = watch([floor, room], () => {
    held = root.value?.contains(document.activeElement) === true
  }, { flush: 'sync' })
  const stop = watch([floor, room, root], () => { void fit() }, { flush: 'post' })

  onMounted(() => {
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => { void fit() })
      for (const el of [barOf(), root.value]) if (el) observer.observe(el)
    }
    const title = barOf()?.querySelector('.record-title')
    if (title && typeof MutationObserver !== 'undefined') {
      titleObserver = new MutationObserver(() => { if (unsaved?.value !== true) void fit() })
      titleObserver.observe(title, { subtree: true, childList: true, characterData: true })
    }
    void fit()
    void document.fonts?.ready.then(() => {
      if (!disposed) void fit()
    })
  })

  onUnmounted(() => {
    disposed = true
    stopHold()
    stopResume?.()
    stopSaved?.()
    stop()
    observer?.disconnect()
    observer = null
    titleObserver?.disconnect()
    titleObserver = null
  })

  return { level }
}
