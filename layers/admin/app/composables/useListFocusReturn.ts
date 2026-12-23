import { nextTick, onUnmounted, watch, type Ref } from 'vue'
import { focusLost } from './useMediaKeyboard'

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

/** Where focus goes in a list once an action or clearing the selection has taken its control away: the row ticked last if it is still listed, else the next row, else the heading. */
export function useListFocusReturn(opts: UseListFocusReturnOptions) {
  let last: string | null = null
  let order: readonly string[] = []
  let pending = false
  let mounted = true
  let timer: ReturnType<typeof setTimeout> | null = null
  onUnmounted(() => {
    mounted = false
    if (timer) clearTimeout(timer)
  })

  function note(id: string) {
    last = id
    order = [...opts.ids()]
  }

  function target(): HTMLElement | null {
    const listed = opts.ids()
    const at = last === null ? -1 : order.indexOf(last)
    const id = last !== null && listed.includes(last) ? last : (order.slice(at + 1).find((other) => listed.includes(other)) ?? listed[Math.max(0, Math.min(at, listed.length - 1))])
    const box = id === undefined ? undefined : (opts.row?.(id) ?? opts.root.value?.querySelectorAll<HTMLElement>('tbody input[type="checkbox"]')[listed.indexOf(id)])
    if (box) return box
    const heading = opts.heading()
    if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1
    return heading
  }

  function returnFocus() {
    if (!pending || opts.holding() || !focusLost()) return
    pending = false
    target()?.focus()
  }

  function schedule() {
    void nextTick(() => {
      if (!mounted) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(returnFocus, 0)
    })
  }

  watch(() => [...opts.selected], (now, earlier) => {
    const ticked = now.filter((id) => !earlier.includes(id)).at(-1)
    if (ticked === undefined) return
    pending = false
    note(ticked)
  })
  watch(opts.holding, (holding) => { if (!holding) schedule() })

  function settle() {
    pending = true
    schedule()
  }

  return {
    /** Puts focus back if a change of the view took it, such as a reload of the list. */
    settle,
    /** Before an action on these entries runs. */
    acted: (ids: readonly string[]) => {
      const first = ids[0]
      if (first === undefined) return
      note(last !== null && ids.includes(last) ? last : first)
      settle()
    },
    /** When the selection is cleared by its button or key. */
    cleared: settle,
  }
}
