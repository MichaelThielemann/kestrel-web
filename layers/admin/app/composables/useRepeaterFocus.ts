import { ref } from 'vue'

const ROWS = ':scope > .ui-repeater__row-wrap > .ui-repeater__row'
const ACTIONS = ':scope > .ui-repeater__head > .ui-repeater__actions'
const CONTROLS = 'input:not([type="hidden"]):not([type="file"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]'
const OTHER = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Puts the focus on the rows of a list, by their position. */
export function useRepeaterFocus() {
  const rowsEl = ref<HTMLElement | null>(null)
  const rowAt = (i: number) => rowsEl.value?.querySelectorAll<HTMLElement>(ROWS)[i]

  function body(i: number) {
    const inside = rowAt(i)?.querySelector<HTMLElement>(':scope > .ui-repeater__body')
    const target = inside?.querySelector<HTMLElement>(CONTROLS)
      ?? inside?.querySelector<HTMLElement>(OTHER)
      ?? rowAt(i)?.querySelector<HTMLElement>('.ui-repeater__toggle')
    target?.focus()
  }

  function remove(i: number): HTMLElement | undefined {
    return rowAt(i)?.querySelector<HTMLElement>(`${ACTIONS} > .ui-repeater__remove`) ?? undefined
  }

  function move(i: number, direction: 'up' | 'down') {
    const buttons = rowAt(i)?.querySelectorAll<HTMLButtonElement>(`${ACTIONS} > .ui-repeater__move`)
    const wanted = buttons?.[direction === 'up' ? 0 : 1]
    ;(wanted && !wanted.disabled ? wanted : remove(i))?.focus()
  }

  function reveal(i: number) {
    const row = rowAt(i)
    if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' })
  }

  return { rowsEl, body, move, remove, reveal }
}
