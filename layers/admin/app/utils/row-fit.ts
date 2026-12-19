/** The far edge of an item in its row, measured from the row's start edge. */
export interface RowBox {
  id: string
  right: number
}

const EPSILON = 0.5

/**
 * The ids of the items that no longer fit a row `frameWidth` wide, so that they move into a menu.
 *
 * All items stay when they fit. Otherwise the menu trigger, `moreWidth` wide, takes its room from the end of the row and every item reaching into that room moves.
 * The result depends only on the item widths and the room, never on which item is selected.
 */
export function hiddenFromRow(boxes: readonly RowBox[], frameWidth: number, moreWidth: number): string[] {
  const last = boxes[boxes.length - 1]
  if (last === undefined || last.right <= frameWidth + EPSILON) return []
  const room = frameWidth - moreWidth
  return boxes.filter((box) => box.right > room + EPSILON).map((box) => box.id)
}

/** Whether a set of actions `natural` wide, which does not shrink, no longer fits the `available` width. */
export function overflows(natural: number, available: number): boolean {
  return natural > available + EPSILON
}
