import { ref } from 'vue'
import type { Ref } from 'vue'

const HEAD = ':scope > .ui-sort-row__head'
const CONTROLS = 'input:not([type="hidden"]):not([type="file"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]'
const OTHER = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Puts the focus on the rows of a list, by their position, and reads what each is called. */
export function useRepeaterFocus(keys: Ref<number[]>) {
  const rowsEl = ref<HTMLElement | null>(null)
  const rowAt = (i: number) => rowsEl.value?.querySelector<HTMLElement>(`:scope > .ui-repeater__row-wrap[data-key="${keys.value[i]}"] > .ui-repeater__row`)
  const inHead = (i: number, selector: string) => rowAt(i)?.querySelector<HTMLElement>(`${HEAD} > ${selector}`) ?? undefined

  const toggle = (i: number) => inHead(i, '.ui-repeater__toggle')

  function body(i: number) {
    const inside = rowAt(i)?.querySelector<HTMLElement>(':scope > .ui-repeater__body')
    const target = inside?.querySelector<HTMLElement>(CONTROLS)
      ?? inside?.querySelector<HTMLElement>(OTHER)
      ?? toggle(i)
    target?.focus()
  }

  function control(i: number, name: 'grip' | 'up' | 'down') {
    inHead(i, `[data-sort="${name}"]`)?.focus()
  }

  function naming(i: number): { name: string, title: string } {
    const row = rowAt(i)
    return { name: row?.getAttribute('aria-label') ?? '', title: row?.dataset.rowTitle ?? '' }
  }

  function reveal(i: number) {
    const row = rowAt(i)
    if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
  }

  function held(): { el: HTMLElement, key: number, at: number } | undefined {
    const el = document.activeElement
    const wraps = [...(rowsEl.value?.children ?? [])]
    const at = wraps.findIndex((wrap) => wrap.contains(el))
    const wrap = wraps[at]
    return el instanceof HTMLElement && wrap instanceof HTMLElement ? { el, key: Number(wrap.dataset.key), at } : undefined
  }

  return { rowsEl, body, control, toggle, naming, reveal, held }
}
