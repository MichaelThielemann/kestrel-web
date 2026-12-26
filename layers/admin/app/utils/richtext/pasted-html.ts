import type { Schema } from '@tiptap/pm/model'
import { detectRichtextLoss, STRUCTURE_FORMATS } from '../richtext-loss'
import { isAllowedLinkHref } from './link-url'
import { PARSED_BLOCKS, sourceOf } from './source-breaks'

/** What stands between two cells of a pasted table row: visible on the website, where a tab or several spaces would shrink to one space. */
export const CELL_SEPARATOR = ' | '

/** What a paste could not bring into the field. */
export interface PasteLoss {
  pictures: number
  embeds: number
  files: number
  /** Horizontal rules, which the field does not offer. */
  rules: number
  /** Tables that became paragraphs. */
  tables: number
  /** Links whose address the website refuses; their words are kept. */
  links: number
  /** The i18n keys of the formats the field does not offer; their words are kept. */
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
const TABLE_PART = /<(?:caption|col|colgroup|tbody|td|tfoot|th|thead|tr)\b/iy
const SPACE_OR_META = /\s+|<meta\b[^>]*>/iy
const LOOKS = ['font-weight', 'font-style', 'text-decoration', 'vertical-align', 'text-align', 'white-space', 'display']
const RULE = 'richtext.horizontalRule'
const LINK = 'richtext.link'
const SCRIPT_ADDRESS = /^\s*(?:data|javascript|vbscript):/i

/** Whether something is missing at all. */
export function lostAnything(loss: PasteLoss): boolean {
  return loss.pictures + loss.embeds + loss.files + loss.rules + loss.tables + loss.links + loss.formats.length > 0
}

/** The loss of a clipboard that holds nothing but files, such as a screenshot. */
export function lossOfFiles(files: Iterable<File>): PasteLoss {
  const types = Array.from(files, (file) => file.type.startsWith('image/'))
  const pictures = types.filter(Boolean).length
  return { pictures, embeds: 0, files: types.length - pictures, rules: 0, tables: 0, links: 0, formats: [] }
}

const isFilled = (element: Element): boolean => (element.textContent ?? '').trim() !== ''

function isUnseen(element: Element): boolean {
  const small = (name: 'width' | 'height') => /^[01](?:px)?$/.test(element.getAttribute(name)?.trim() ?? '') || /^[01](?:px)?$/.test(element instanceof HTMLElement ? element.style[name] : '')
  return element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true' || small('width') || small('height') || (element instanceof HTMLElement && element.style.display === 'none')
}

function startsInsideTable(html: string): boolean {
  let at = 0
  for (;;) {
    SPACE_OR_META.lastIndex = at
    if (html.startsWith('<!--', at)) {
      const end = html.indexOf('-->', at)
      if (end < 0) return false
      at = end + 3
    } else if (SPACE_OR_META.test(html)) at = SPACE_OR_META.lastIndex
    else break
  }
  TABLE_PART.lastIndex = at
  return TABLE_PART.test(html)
}

function targetsOf(body: HTMLElement, selector: string): Iterable<HTMLElement> {
  try {
    return body.querySelectorAll<HTMLElement>(selector)
  } catch {
    return []
  }
}

function inlineStyleRules(document: Document): void {
  for (const element of [...document.querySelectorAll('style')].reverse()) {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(element.textContent ?? '')
    element.remove()
    for (const rule of [...sheet.cssRules].reverse()) {
      if (!(rule instanceof CSSStyleRule)) continue
      const looks = LOOKS.map((name) => [name, rule.style.getPropertyValue(name)] as const).filter(([, value]) => value !== '')
      if (!looks.length) continue
      for (const target of targetsOf(document.body, rule.selectorText)) {
        for (const [name, value] of looks) if (target.style.getPropertyValue(name) === '') target.style.setProperty(name, value)
      }
    }
  }
}

function styled(from: Element | null, tag: 'span' | 'div', content: (Node | string)[]): (Node | string)[] {
  const style = from?.getAttribute('style')
  if (!from || !style) return content
  const wrapper = from.ownerDocument.createElement(tag)
  wrapper.setAttribute('style', style)
  wrapper.append(...content)
  return [wrapper]
}

function dropAll(body: HTMLElement, selector: string): number {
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
    if (PARSED_BLOCKS.has(element.tagName) || element.matches(RUN_ON_BLOCKS)) element.replaceWith(' ', ...styled(element, 'span', [...element.childNodes]), ' ')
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
  const content = cells.slice(0, cells.findLastIndex(isFilled) + 1).flatMap((cell, at) => [...(at > 0 ? [CELL_SEPARATOR] : []), ...flatten(cell)])
  return blockOf('p', styledByTable(row, 'span', content), row.ownerDocument)
}

function cellBlocks(row: HTMLTableRowElement): HTMLElement[] {
  return [...row.cells].map((cell) => blockOf('div', styledByTable(row, 'div', styled(cell, 'div', [...cell.childNodes])), row.ownerDocument))
}

function unfoldTables(body: HTMLElement): { tables: number; rows: HTMLElement[] } {
  const rows: HTMLElement[] = []
  let tables = 0
  for (const table of [...body.querySelectorAll('table')].reverse()) {
    const shown = [...table.rows].filter((row) => isFilled(row) || !isUnseen(row))
    const grid = shown.some((row) => [...row.cells].filter(isFilled).length > 1)
    const blocks = shown.flatMap((row) => (grid && row.cells.length > 1 ? [rowParagraph(row)] : cellBlocks(row)))
    table.replaceWith(...(table.caption ? [table.caption] : []), ...blocks)
    if (grid) {
      tables++
      rows.push(...blocks)
    }
  }
  return { tables, rows }
}

function separateRunOnBlocks(body: HTMLElement): void {
  for (const element of [...body.querySelectorAll(RUN_ON_BLOCKS)].reverse()) element.replaceWith(blockOf('div', styled(element, 'div', [...element.childNodes]), body.ownerDocument))
}

function lostFormats(body: HTMLElement, html: string, schema: Schema): Pick<PasteLoss, 'rules' | 'links' | 'formats'> {
  const lost = (detectRichtextLoss(schema, html)?.formats ?? []).filter((key) => STRUCTURE_FORMATS.has(key))
  const refused = [...body.querySelectorAll('a[href]')].filter((link) => {
    const href = link.getAttribute('href') ?? ''
    return isFilled(link) && !isAllowedLinkHref(href) && !SCRIPT_ADDRESS.test(href)
  }).length
  const offersLinks = schema.marks.link !== undefined
  return {
    rules: lost.includes(RULE) ? body.querySelectorAll('hr').length : 0,
    links: offersLinks ? refused : 0,
    formats: [...lost.filter((key) => key !== RULE), ...(refused > 0 && !offersLinks && !lost.includes(LINK) ? [LINK] : [])],
  }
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
 * cells only arranges its content and is unwrapped without counting. The look of a cell, of what holds it and of the
 * style rules that come with the HTML goes over to the words. Pictures and embedded content are taken out and counted
 * unless nobody could see them.
 */
export function readPastedHtml(html: string, schema: Schema): PastedHtml {
  const parsed = new DOMParser().parseFromString(startsInsideTable(html) ? `<table>${html}</table>` : html, 'text/html')
  const { body } = parsed
  inlineStyleRules(parsed)
  const embeds = dropAll(body, EMBEDS)
  const pictures = dropAll(body, PICTURES)
  if (body.querySelector('table')) for (const slice of body.querySelectorAll('[data-pm-slice]')) slice.removeAttribute('data-pm-slice')
  const { tables, rows } = unfoldTables(body)
  separateRunOnBlocks(body)
  const texts = rows.length ? textsOf(body) : []
  const inRow = (text: Text | undefined) => text !== undefined && rows.some((row) => row.contains(text))
  const read = sourceOf(body)
  return { html: read, loss: { pictures, embeds, files: 0, tables, ...lostFormats(body, read, schema) }, startsWithRow: inRow(texts[0]), endsWithRow: inRow(texts.at(-1)) }
}
