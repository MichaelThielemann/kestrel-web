import { nextTick, onUnmounted, watch, type Ref } from 'vue'
import { focusLost } from './useMediaKeyboard'

const EVERY = Symbol('every')

export interface UseListFocusReturnOptions {
  /** The view that holds the table; its row checkboxes stand in the order of `ids` unless `row` names another control. */
  root: Ref<HTMLElement | null>
  ids: () => readonly string[]
  selected: ReadonlySet<string>
  /** Whether an action is running or a dialog of one is open. */
  holding: () => boolean
  /** The control of a row in a view without row checkboxes, such as a tree. */
  row?: (id: string) => HTMLElement | null | undefined
  /** Focused when no row is left to take focus. */
  heading: () => HTMLElement | null
}

/** Where focus goes in a list once an action or clearing the selection has taken its control away: the row ticked last if it is still listed, else the next row, else the heading. After several rows were ticked at once it is the box in the table head. */
export function useListFocusReturn(opts: UseListFocusReturnOptions) {
  let last: string | typeof EVERY | null = null
  let order: readonly string[] = []
  let pending = false
  let mounted = true
  let timer: ReturnType<typeof setTimeout> | null = null
  onUnmounted(() => {
    mounted = false
    if (timer) clearTimeout(timer)
  })

  function note(id: string | typeof EVERY) {
    last = id
    order = [...opts.ids()]
  }

  function rowTarget(listed: readonly string[]): HTMLElement | null | undefined {
    if (last === EVERY)
      return listed.length ? opts.root.value?.querySelector<HTMLElement>('thead input[type="checkbox"]') : undefined
    const at = last === null ? -1 : order.indexOf(last)
    const id =
      last !== null && listed.includes(last)
        ? last
        : (order.slice(at + 1).find((other) => listed.includes(other)) ??
          listed[Math.max(0, Math.min(at, listed.length - 1))])
    if (id === undefined) return undefined
    return (
      opts.row?.(id) ??
      opts.root.value?.querySelectorAll<HTMLElement>('tbody input[type="checkbox"]')[listed.indexOf(id)]
    )
  }

  function target(): HTMLElement | null {
    const row = rowTarget(opts.ids())
    if (row) return row
    const heading = opts.heading()
    if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1
    return heading
  }

  function returnFocus() {
    if (!pending || opts.holding() || !focusLost()) return
    pending = false
    target()?.focus({ preventScroll: last === EVERY })
  }

  function schedule() {
    void nextTick(() => {
      if (!mounted) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(returnFocus, 0)
    })
  }

  watch(
    () => [...opts.selected],
    (now, earlier) => {
      const before = new Set(earlier)
      const ticked = now.filter((id) => !before.has(id))
      const [first] = ticked
      if (first === undefined) return
      pending = false
      note(ticked.length > 1 ? EVERY : first)
    },
  )
  watch(opts.holding, (holding) => {
    if (!holding) schedule()
  })

  function settle() {
    pending = true
    schedule()
  }

  function acted(ids: readonly string[]) {
    const first = ids[0]
    if (first === undefined) return
    const kept = last === EVERY ? ids.length > 1 : last !== null && ids.includes(last)
    note(kept && last !== null ? last : first)
    settle()
  }

  function focusedRow(): string | undefined {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !opts.root.value?.contains(active)) return undefined
    const listed = opts.ids()
    const named = listed.find((id) => opts.row?.(id)?.contains(active) === true)
    if (named !== undefined) return named
    const box = active.closest('tr')?.querySelector('input[type="checkbox"]')
    return listed[
      [...opts.root.value.querySelectorAll('tbody input[type="checkbox"]')].findIndex((entry) => entry === box)
    ]
  }

  async function reloading<T>(reload: () => Promise<T>): Promise<T> {
    const row = focusedRow()
    if (row !== undefined) acted([row])
    const result = await reload()
    if (row !== undefined) settle()
    return result
  }

  return {
    /** Runs a reload of the list: focus stays on its row, or goes to the next one where that row is gone. */
    reloading,
    /** Puts focus back if a change of the view took it, such as a reload of the list. */
    settle,
    /** Before an action on these entries runs. */
    acted,
    /** When the selection is cleared by its button or key. */
    cleared: settle,
  }
}
