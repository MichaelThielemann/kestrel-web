import { PARSED_BLOCKS } from './source-breaks'

/** What stands between two cells of a table row: visible on the website, where a tab or several spaces would shrink to one space. */
export const CELL_SEPARATOR = ' | '

const RUN_ON_BLOCKS = 'caption, dt, legend, main, nav, summary'

/** Whether `element` holds words. */
export const isFilled = (element: Element): boolean => (element.textContent ?? '').trim() !== ''

function isUnseen(element: Element): boolean {
  const small = (name: 'width' | 'height') =>
    /^[01](?:px)?$/.test(element.getAttribute(name)?.trim() ?? '') ||
    /^[01](?:px)?$/.test(element instanceof HTMLElement ? element.style[name] : '')
  return (
    element.hasAttribute('hidden') ||
    element.getAttribute('aria-hidden') === 'true' ||
    small('width') ||
    small('height') ||
    (element instanceof HTMLElement && element.style.display === 'none')
  )
}

function styled(from: Element | null, tag: 'span' | 'div', content: (Node | string)[]): (Node | string)[] {
  const style = from?.getAttribute('style')
  if (!from || !style) return content
  const wrapper = from.ownerDocument.createElement(tag)
  wrapper.setAttribute('style', style)
  wrapper.append(...content)
  return [wrapper]
}

/** Takes the elements `selector` finds out of `body`, with what held nothing else; returns how many of them could be seen. */
export function takeOut(body: HTMLElement, selector: string): number {
  const found = [...body.querySelectorAll(selector)].filter((element) => !element.parentElement?.closest(selector))
  const seen = found.filter((element) => !isUnseen(element)).length
  const emptied = new Set<Element>()
  for (const element of found) {
    if (element.parentElement) emptied.add(element.parentElement)
    element.replaceWith(isUnseen(element) ? '' : ' ')
  }
  if (found.length === 0) return 0
  for (const element of [...body.querySelectorAll(':not(td, th)')].reverse()) {
    if (!emptied.has(element) || element.childElementCount > 0 || isFilled(element)) continue
    if (element.parentElement) emptied.add(element.parentElement)
    element.replaceWith(' ')
  }
  return seen
}

function flatten(cell: Element): (Node | string)[] {
  for (const element of [...cell.querySelectorAll('*')].reverse()) {
    if (PARSED_BLOCKS.has(element.tagName) || element.matches(RUN_ON_BLOCKS))
      element.replaceWith(' ', ...styled(element, 'span', [...element.childNodes]), ' ')
  }
  return styled(cell, 'span', [...cell.childNodes])
}

function blockOf(tag: 'p' | 'div', content: (Node | string)[], document: Document): HTMLElement {
  const block = document.createElement(tag)
  block.append(...content)
  return block
}

function styledByTable(row: HTMLTableRowElement, tag: 'span' | 'div', content: (Node | string)[]): (Node | string)[] {
  return [row, row.parentElement, row.closest('table')].reduce((inside, around) => styled(around, tag, inside), content)
}

function rowParagraph(row: HTMLTableRowElement): HTMLElement {
  const cells = [...row.cells]
  const content = cells
    .slice(0, cells.findLastIndex(isFilled) + 1)
    .flatMap((cell, at) => [...(at > 0 ? [CELL_SEPARATOR] : []), ...flatten(cell)])
  return blockOf('p', styledByTable(row, 'span', content), row.ownerDocument)
}

function cellBlocks(row: HTMLTableRowElement): HTMLElement[] {
  return [...row.cells].map((cell) =>
    blockOf('div', styledByTable(row, 'div', styled(cell, 'div', [...cell.childNodes])), row.ownerDocument),
  )
}

/**
 * Turns every table of `body` into paragraphs, one per row with `CELL_SEPARATOR` between its cells; empty cells before
 * the last filled one keep their place. A table without a row of two filled cells only arranges its content: it is
 * unwrapped and not among `tables`.
 */
export function unfoldTables(body: HTMLElement): { tables: number; rows: HTMLElement[] } {
  const rows: HTMLElement[] = []
  let tables = 0
  for (const table of [...body.querySelectorAll('table')].reverse()) {
    const shown = [...table.rows].filter((row) => isFilled(row) || !isUnseen(row))
    const grid = shown.some((row) => [...row.cells].filter(isFilled).length > 1)
    const blocks = shown.flatMap((row) => (grid && row.cells.length > 1 ? [rowParagraph(row)] : cellBlocks(row)))
    table.replaceWith(...table.querySelectorAll(':scope > caption'), ...blocks)
    if (grid) {
      tables++
      rows.push(...blocks)
    }
  }
  return { tables, rows }
}

/** Puts the elements the editor's parser would run together with the words around them into blocks of their own. */
export function separateRunOnBlocks(body: HTMLElement): void {
  for (const element of [...body.querySelectorAll(RUN_ON_BLOCKS)].reverse())
    element.replaceWith(blockOf('div', styled(element, 'div', [...element.childNodes]), body.ownerDocument))
}
