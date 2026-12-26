const ITEM = 'richtext.loss.format.itemNumber'
const REVERSED = 'richtext.loss.format.reversed'

const integer = (value: string | null): number | undefined => (value !== null && /^\s*-?\d+\s*$/.test(value) ? Number(value) : undefined)

/** The i18n key of each place in `body` whose numbering the editor cannot keep: a list that counts backwards, and each item with another number than the one counted. */
export function numberingLost(body: HTMLElement): string[] {
  return [...body.querySelectorAll('ol')].flatMap((list) => {
    const items = list.querySelectorAll(':scope > li')
    const reversed = list.hasAttribute('reversed')
    let next = integer(list.getAttribute('start')) ?? (reversed ? items.length : 1)
    const lost: string[] = reversed ? [REVERSED] : []
    for (const item of items) {
      const own = integer(item.getAttribute('value'))
      if (own !== undefined && own !== next) lost.push(ITEM)
      next = (own ?? next) + (reversed ? -1 : 1)
    }
    return lost
  })
}

/** Whether `format` is one of the keys `numberingLost()` answers with. */
export const isNumbering = (format: string): boolean => format === ITEM || format === REVERSED
