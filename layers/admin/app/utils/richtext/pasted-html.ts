import type { Schema } from '@tiptap/pm/model'
import { isAllowedLinkHref } from './link-url'
import { selectorOf } from './editor-support'
import { numberingLost } from './list-numbering'
import { sourceOf } from './source-breaks'
import { structuresNotOffered } from './structure-formats'
import { isFilled, separateRunOnBlocks, takeOut, unfoldTables } from './unfold'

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
  /** The i18n key of each place whose numbering the field cannot keep. */
  numbering: string[]
}

/** Pasted HTML as the editor can take it. */
export interface PastedHtml {
  html: string
  loss: PasteLoss
  /** Whether the first and the last text is a table row, which stays a paragraph of its own instead of joining the text around the cursor. */
  startsWithRow: boolean
  endsWithRow: boolean
}

const TABLE_PART = /<(?:caption|col|colgroup|tbody|td|tfoot|th|thead|tr)\b/iy
const SPACE_OR_META = /\s+|<meta\b[^>]*>/iy
const LOOKS = ['font-weight', 'font-style', 'text-decoration', 'vertical-align', 'white-space', 'display']
const RULE = 'richtext.horizontalRule'
const LINK = 'richtext.link'
const SCRIPT_ADDRESS = /^\s*(?:data|javascript|vbscript):/i

/** Whether something is missing at all. */
export function lostAnything(loss: PasteLoss): boolean {
  return (
    loss.pictures +
      loss.embeds +
      loss.files +
      loss.rules +
      loss.tables +
      loss.links +
      loss.formats.length +
      loss.numbering.length >
    0
  )
}

/** The loss of a clipboard that holds nothing but files, such as a screenshot. */
export function lossOfFiles(files: Iterable<File>): PasteLoss {
  const types = Array.from(files, (file) => file.type.startsWith('image/'))
  const pictures = types.filter(Boolean).length
  return {
    pictures,
    embeds: 0,
    files: types.length - pictures,
    rules: 0,
    tables: 0,
    links: 0,
    formats: [],
    numbering: [],
  }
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
      const looks = LOOKS.map((name) => [name, rule.style.getPropertyValue(name)] as const).filter(
        ([, value]) => value !== '',
      )
      if (!looks.length) continue
      for (const target of targetsOf(document.body, rule.selectorText)) {
        for (const [name, value] of looks)
          if (target.style.getPropertyValue(name) === '') target.style.setProperty(name, value)
      }
    }
  }
}

function takeOutAlignment(body: HTMLElement): void {
  for (const element of body.querySelectorAll('[style]')) {
    if (!(element instanceof HTMLElement) || element.style.textAlign === '') continue
    element.style.removeProperty('text-align')
    if (element.style.length === 0) element.removeAttribute('style')
  }
}

function lostFormats(body: HTMLElement, html: string, schema: Schema): Pick<PasteLoss, 'rules' | 'links' | 'formats'> {
  const lost = structuresNotOffered(schema, html)
  const refused = [...body.querySelectorAll('a[href]')].filter((link) => {
    const href = link.getAttribute('href') ?? ''
    return isFilled(link) && !isAllowedLinkHref(href) && !SCRIPT_ADDRESS.test(href)
  }).length
  const offersLinks = schema.marks.link !== undefined
  return {
    rules: lost.includes(RULE) ? body.querySelectorAll('hr').length : 0,
    links: offersLinks ? refused : 0,
    formats: [
      ...lost.filter((key) => key !== RULE),
      ...(refused > 0 && !offersLinks && !lost.includes(LINK) ? [LINK] : []),
    ],
  }
}

function textsOf(body: HTMLElement): Text[] {
  const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walker.nextNode())
    if (walker.currentNode instanceof Text && walker.currentNode.data.trim() !== '') texts.push(walker.currentNode)
  return texts
}

/**
 * Reads pasted HTML for a field with this `schema`. A table becomes one paragraph per row with `CELL_SEPARATOR`
 * between its cells; empty cells before the last filled one keep their place. A table without a row of two filled
 * cells only arranges its content and is unwrapped without counting. The look of a cell, of what holds it and of the
 * style rules that come with the HTML goes over to the words, except for the alignment, which no text may hold.
 * Pictures and embedded content are taken out and counted unless nobody could see them.
 */
export function readPastedHtml(html: string, schema: Schema): PastedHtml {
  const parsed = new DOMParser().parseFromString(startsInsideTable(html) ? `<table>${html}</table>` : html, 'text/html')
  const { body } = parsed
  inlineStyleRules(parsed)
  takeOutAlignment(body)
  const embeds = takeOut(body, selectorOf('embed'))
  const pictures = takeOut(body, selectorOf('picture'))
  if (body.querySelector('table'))
    for (const slice of body.querySelectorAll('[data-pm-slice]')) slice.removeAttribute('data-pm-slice')
  const numbering = numberingLost(body)
  const { tables, rows } = unfoldTables(body)
  separateRunOnBlocks(body)
  const texts = rows.length ? textsOf(body) : []
  const inRow = (text: Text | undefined) => text !== undefined && rows.some((row) => row.contains(text))
  const read = sourceOf(body)
  return {
    html: read,
    loss: { pictures, embeds, files: 0, tables, ...lostFormats(body, read, schema), numbering },
    startsWithRow: inRow(texts[0]),
    endsWithRow: inRow(texts.at(-1)),
  }
}
