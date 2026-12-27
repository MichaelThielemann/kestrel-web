import { reactive, watch } from 'vue'
import type { Ref } from 'vue'
import type { RowErrorMap } from '../utils/row-errors'
import type { RowsReplaced } from './useRepeater'

const OPEN_UP_TO = 3

export interface UseRowDisclosureOptions {
  rowErrors: () => RowErrorMap | undefined
  /** The number of undo and redo steps the form has taken. */
  restores: () => number | undefined
  /** An undo or redo changed the row at `index`. */
  restored: (index: number) => void
  /** The keys that were open when the list last left the screen. */
  remembered?: readonly number[]
}

/** Which rows of a list are open, by row key: the state of the screen, not of the content. */
export function useRowDisclosure(keys: Ref<number[]>, opts: UseRowDisclosureOptions) {
  const open = reactive(new Set<number>())

  function openAll(which: readonly number[]) {
    for (const key of which) open.add(key)
  }
  function startOpen() {
    open.clear()
    if (keys.value.length <= OPEN_UP_TO) openAll(keys.value)
  }
  if (opts.remembered) openAll(opts.remembered.filter((key) => keys.value.includes(key)))
  else startOpen()

  let seen = opts.restores()
  watch(
    opts.restores,
    (value) => {
      seen = value
    },
    { flush: 'post' },
  )

  function replaced({ wasEmpty, added, changed }: RowsReplaced) {
    const restored = opts.restores() !== seen
    seen = opts.restores()
    if (wasEmpty) startOpen()
    else if (keys.value.length <= OPEN_UP_TO) openAll(added)
    if (!restored || changed.length === 0) return
    openAll(changed)
    opts.restored(keys.value.indexOf(changed[0]!))
  }

  watch(
    opts.rowErrors,
    (errors) => {
      openAll(Object.keys(errors ?? {}).flatMap((i) => keys.value[Number(i)] ?? []))
    },
    { immediate: true },
  )

  return {
    replaced,
    openKeys: () => keys.value.filter((key) => open.has(key)),
    isOpen: (key: number) => open.has(key),
    show: (key: number) => {
      open.add(key)
    },
    toggle: (key: number) => {
      if (!open.delete(key)) open.add(key)
    },
    expandAll: () => openAll(keys.value),
    collapseAll: () => open.clear(),
  }
}
