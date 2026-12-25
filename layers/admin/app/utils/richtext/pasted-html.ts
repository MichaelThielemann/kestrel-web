import type { Schema } from '@tiptap/pm/model'
import { detectRichtextLoss, STRUCTURE_FORMATS } from '../richtext-loss'
import { isAllowedLinkHref } from './link-url'
import { PARSED_BLOCKS, sourceOf } from './source-breaks'

/** What stands between two cells of a pasted table row: visible on the website, where a tab or several spaces would shrink to one space. */
export const CELL_SEPARATOR = ' | '

/** What a paste could not bring into the field. `formats` are i18n keys of structure the field does not offer; its words are kept. */
export interface PasteLoss {
  pictures: number
  embeds: number
  files: number
  tables: number
  formats: string[]
}

/** Pasted HTML as the editor can take it. */
export interface PastedHtml {
  html: string
  loss: PasteLoss
  /** Whether the first and the last text is a table row, which stays a paragraph of its own instead of joining the text around the cursor. */
  startsWithRow: boolean
  endsWithRow: boolean
}

const PICTURES = 'img, svg'
const EMBEDS = 'iframe, video, audio, object, embed, canvas'
const RUN_ON_BLOCKS = 'caption, dt, legend, main, nav, summary'
const TABLE_PART = /^(?:\s|<!--[\s\S]*?-->|<meta\b[^>]*>)*<(?:caption|col|colgroup|tbody|td|tfoot|th|thead|tr)\b/i
const SCRIPT_ADDRESS = /^\s*(?:data|javascript|vbscript):/i

/** Whether something is missing at all. */
export function lostAnything(loss: PasteLoss): boolean {
  return loss.pictures + loss.embeds + loss.files + loss.tables + loss.formats.length > 0
}

/** The loss of a clipboard that holds nothing but files, such as a screenshot. */
export function lossOfFiles(files: Iterable<File>): PasteLoss {
  const types = Array.from(files, (file) => file.type.startsWith('image/'))
  const pictures = types.filter(Boolean).length
  return { pictures, embeds: 0, files: types.length - pictures, tables: 0, formats: [] }
}

const isFilled = (element: Element): boolean => (element.textContent ?? '').trim() !== ''

function isUnseen(element: Element): boolean {
  const small = (name: 'width' | 'height') => /^[01](?:px)?$/.test(element.getAttribute(name)?.trim() ?? '') || /^[01](?:px)?$/.test(element instanceof HTMLElement ? element.style[name] : '')
  return element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true' || small('width') || small('height') || (element instanceof HTMLElement && element.style.display === 'none')
}

function takeOut(element: Element, body: HTMLElement): void {
  let gone = element
  let parent = gone.parentElement
  gone.replaceWith(isUnseen(gone) ? '' : ' ')
  while (parent && parent !== body && !parent.matches('td, th') && parent.childElementCount === 0 && !isFilled(parent)) {
    gone = parent
    parent = gone.parentElement
    gone.replaceWith(' ')
  }
}

function dropAll(body: HTMLElement, selector: string): number {
  const found = [...body.querySelectorAll(selector)].filter((element) => !element.parentElement?.closest(selector))
  for (const element of found) takeOut(element, body)
  return found.filter((element) => !isUnseen(element)).length
}

function flatten(cell: Element): Node[] {
  for (const element of [...cell.querySelectorAll('*')].reverse()) {
    if (PARSED_BLOCKS.has(element.tagName) || element.matches(RUN_ON_BLOCKS)) element.replaceWith(' ', ...element.childNodes, ' ')
  }
  return [...cell.childNodes]
}

function unwrapped(cell: Element): HTMLElement {
  const block = cell.ownerDocument.createElement('div')
  block.append(...cell.childNodes)
  return block
}

function rowParagraph(row: HTMLTableRowElement): HTMLElement {
  const paragraph = row.ownerDocument.createElement('p')
  const cells = [...row.cells]
  for (const [at, cell] of cells.slice(0, cells.findLastIndex(isFilled) + 1).entries()) {
    if (at > 0) paragraph.append(CELL_SEPARATOR)
    paragraph.append(...flatten(cell))
  }
  return paragraph
}

function unfoldTables(body: HTMLElement): { tables: number; rows: HTMLElement[] } {
  const rows: HTMLElement[] = []
  let tables = 0
  for (const table of [...body.querySelectorAll('table')].reverse()) {
    const grid = [...table.rows].some((row) => [...row.cells].filter(isFilled).length > 1)
    const blocks = [...table.rows].flatMap((row) => (grid && row.cells.length > 1 ? [rowParagraph(row)] : [...row.cells].map(unwrapped)))
    table.replaceWith(...(table.caption ? [table.caption] : []), ...blocks)
    if (grid) {
      tables++
      rows.push(...blocks)
    }
  }
  return { tables, rows }
}

function separateRunOnBlocks(body: HTMLElement): void {
  for (const element of [...body.querySelectorAll(RUN_ON_BLOCKS)].reverse()) {
    const block = body.ownerDocument.createElement('div')
    block.append(...element.childNodes)
    element.replaceWith(block)
  }
}

function lostFormats(body: HTMLElement, html: string, schema: Schema): string[] {
  const formats = (detectRichtextLoss(schema, html)?.formats ?? []).filter((key) => STRUCTURE_FORMATS.has(key))
  const refused = [...body.querySelectorAll('a[href]')].some((link) => {
    const href = link.getAttribute('href') ?? ''
    return isFilled(link) && !isAllowedLinkHref(href) && !SCRIPT_ADDRESS.test(href)
  })
  return refused && !formats.includes('richtext.link') ? [...formats, 'richtext.link'] : formats
}

function textsOf(body: HTMLElement): Text[] {
  const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walker.nextNode()) if (walker.currentNode instanceof Text && walker.currentNode.data.trim() !== '') texts.push(walker.currentNode)
  return texts
}

/**
 * Reads pasted HTML for a field with this `schema`. A table becomes one paragraph per row with `CELL_SEPARATOR`
 * between its cells; empty cells before the last filled one keep their place. A table without a row of two filled
 * cells only arranges its content and is unwrapped without counting. Pictures and embedded content are taken out and
 * counted unless nobody could see them.
 */
export function readPastedHtml(html: string, schema: Schema): PastedHtml {
  const body = new DOMParser().parseFromString(TABLE_PART.test(html) ? `<table>${html}</table>` : html, 'text/html').body
  const embeds = dropAll(body, EMBEDS)
  const pictures = dropAll(body, PICTURES)
  if (body.querySelector('table')) for (const slice of body.querySelectorAll('[data-pm-slice]')) slice.removeAttribute('data-pm-slice')
  const { tables, rows } = unfoldTables(body)
  separateRunOnBlocks(body)
  const texts = rows.length ? textsOf(body) : []
  const inRow = (text: Text | undefined) => text !== undefined && rows.some((row) => row.contains(text))
  const read = sourceOf(body)
  return { html: read, loss: { pictures, embeds, files: 0, tables, formats: lostFormats(body, read, schema) }, startsWithRow: inRow(texts[0]), endsWithRow: inRow(texts.at(-1)) }
}
