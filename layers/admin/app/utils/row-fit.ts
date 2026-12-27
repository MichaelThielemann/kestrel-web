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

/**
 * Measures a rich text toolbar row: the ids of its strip items that no longer fit beside what stands before the strip
 * and, when `reserveTrailing` is set, one more button at the row's end, and whether the select's shown label is cut off.
 */
export function measureToolbarRow(
  row: HTMLElement,
  strip: HTMLElement,
  blockBox: HTMLElement | null,
  reserveTrailing: boolean,
): { hidden: string[]; blockCut: boolean } {
  const style = getComputedStyle(row)
  const gap = Number.parseFloat(style.columnGap) || 0
  const unit = Number.parseFloat(getComputedStyle(strip).getPropertyValue('--k-h-control-sm')) || 26
  const reserved = reserveTrailing ? unit + gap : 0
  let leading = 0
  for (let el = strip.previousElementSibling; el instanceof HTMLElement; el = el.previousElementSibling) {
    if (el.offsetWidth === 0) continue
    const { marginLeft, marginRight } = getComputedStyle(el)
    leading += el.offsetWidth + (Number.parseFloat(marginLeft) || 0) + (Number.parseFloat(marginRight) || 0) + gap
  }
  const room = Math.max(0, row.clientWidth - leading - reserved)
  const rtl = style.direction === 'rtl'
  const origin = strip.getBoundingClientRect()
  const boxes = Array.from(strip.querySelectorAll<HTMLElement>('[data-item]'), (item) => {
    const box = item.getBoundingClientRect()
    return { id: item.dataset.item ?? '', right: rtl ? origin.right - box.left : box.right - origin.left }
  })
  const shown = blockBox?.querySelector<HTMLElement>('.ui-select__value')
  return {
    hidden: hiddenFromRow(boxes, room, unit + gap),
    blockCut: shown ? shown.scrollWidth > shown.clientWidth : false,
  }
}
