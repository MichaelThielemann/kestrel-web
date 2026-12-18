export function reorder<T>(arr: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) {
    return [...arr]
  }
  const result = [...arr]
  const [item] = result.splice(from, 1)
  if (item === undefined) return result
  result.splice(to, 0, item)
  return result
}

export interface RowRect {
  top: number
  height: number
}

export function dropGapIndex(rects: readonly RowRect[], pointerY: number): number {
  let index = 0
  for (const rect of rects) {
    if (pointerY > rect.top + rect.height / 2) index++
  }
  return index
}

export function reorderTargetIndex(gapIndex: number, sourceIndex: number): number {
  return gapIndex > sourceIndex ? gapIndex - 1 : gapIndex
}

/** Moves the entry shown at `from` to where the entry shown at `to` stands, in a list of which only `shown` is visible; entries that are not shown keep their place relative to each other. */
export function reorderShown<T>(all: readonly T[], shown: readonly T[], from: number, to: number): T[] {
  const moving = shown[from]
  const target = shown[to]
  if (moving === undefined || target === undefined || from === to) return [...all]
  const rest = all.filter((entry) => entry !== moving)
  const at = rest.indexOf(target)
  if (at < 0) return [...all]
  rest.splice(to > from ? at + 1 : at, 0, moving)
  return rest
}
