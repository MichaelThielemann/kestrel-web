import { onBeforeUnmount, ref } from 'vue'
import type { Ref } from 'vue'

const HEAD = ':scope > .ui-sort-row__head'
const TEXT = '[contenteditable="true"]'
const CONTROLS = `input:not([type="hidden"]):not([type="file"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), ${TEXT}`
const OTHER = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Puts the focus on the rows of a list, by their position, and reads what each is called. */
export function useRepeaterFocus(keys: Ref<number[]>) {
  const rowsEl = ref<HTMLElement | null>(null)
  const rowAt = (i: number) =>
    rowsEl.value?.querySelector<HTMLElement>(
      `:scope > .ui-repeater__row-wrap[data-key="${keys.value[i]}"] > .ui-repeater__row`,
    )
  const inHead = (i: number, selector: string) =>
    rowAt(i)?.querySelector<HTMLElement>(`${HEAD} > ${selector}`) ?? undefined

  const toggle = (i: number) => inHead(i, '.ui-repeater__toggle')

  let waiting: MutationObserver | undefined
  const stopWaiting = () => waiting?.disconnect()
  onBeforeUnmount(stopWaiting)

  const pending = (cell: Element) =>
    cell.childElementCount === 0 || (cell.querySelector('.ui-richtext') !== null && cell.querySelector(TEXT) === null)

  function body(i: number) {
    stopWaiting()
    const inside = rowAt(i)?.querySelector<HTMLElement>(':scope > .ui-repeater__body')
    const first = inside?.querySelector('.ui-field-cell')
    if (inside && first && pending(first)) {
      const parked = toggle(i)
      parked?.focus()
      waiting = new MutationObserver(() => {
        if (!pending(first) && document.activeElement === parked) body(i)
      })
      waiting.observe(inside, { childList: true, subtree: true })
      return
    }
    const target =
      inside?.querySelector<HTMLElement>(CONTROLS) ?? inside?.querySelector<HTMLElement>(OTHER) ?? toggle(i)
    target?.focus()
  }

  function control(i: number, name: 'grip' | 'up' | 'down') {
    const wanted = inHead(i, `[data-sort="${name}"]`)
    const shown = wanted && getComputedStyle(wanted).display !== 'none'
    ;(shown ? wanted : inHead(i, '.ui-sort-row__narrow > [aria-haspopup]'))?.focus()
  }

  function naming(i: number): { name: string; title: string } {
    const row = rowAt(i)
    return { name: row?.getAttribute('aria-label') ?? '', title: row?.dataset.rowTitle ?? '' }
  }

  function reveal(i: number) {
    const row = rowAt(i)
    if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
  }

  function held(): { el: HTMLElement; key: number; at: number } | undefined {
    const el = document.activeElement
    const wraps = [...(rowsEl.value?.children ?? [])]
    const at = wraps.findIndex((wrap) => wrap.contains(el))
    const wrap = wraps[at]
    return el instanceof HTMLElement && wrap instanceof HTMLElement
      ? { el, key: Number(wrap.dataset.key), at }
      : undefined
  }

  return { rowsEl, body, control, toggle, naming, reveal, held }
}
