import { EDITOR_ATTRIBUTES, EDITOR_ELEMENTS, FORMAT_OF } from './editor-support'
import { isAllowedLinkHref } from './link-url'
import { CELL_SEPARATOR } from './unfold'

/** The characters of a text without its white space, each with the element it stands in, in the order the editor reads them. */
export interface Characters {
  text: string
  at: Element[]
}

type Ways = ReadonlyMap<string, Element>

const UNREAD: ReadonlySet<string> = new Set(['head', 'noscript', 'object', 'script', 'style', 'title'])
const LOOK = 'richtext.loss.format.look'
const LINK = 'richtext.link'
const BAR = CELL_SEPARATOR.trim()
const STANDS_FOR: Readonly<Record<string, string>> = { b: 'strong', i: 'em' }

const childrenOf = (element: Element): Iterable<Node> =>
  element.localName === 'table'
    ? [...element.querySelectorAll(':scope > caption'), ...(element instanceof HTMLTableElement ? element.rows : [])]
    : element.childNodes

/** Reads the words of `body`; a table gives its captions first and its rows in the order they are shown. */
export function charactersOf(body: Element): Characters {
  const parts: string[] = []
  const at: Element[] = []
  const read = (element: Element): void => {
    for (const child of childrenOf(element)) {
      if (child instanceof Text) {
        const words = child.data.replace(/\s+/g, '')
        parts.push(words)
        for (let i = 0; i < words.length; i++) at.push(element)
      } else if (child instanceof Element && !UNREAD.has(child.localName)) read(child)
    }
  }
  read(body)
  return { text: parts.join(''), at }
}

/** The i18n key that names a way words are shown, which is its first word; an address, a level or a value may follow. */
export const nameOfWay = (way: string): string => way.split(' ', 1)[0] ?? ''

const nested = (around: Ways, keys: readonly (string | undefined)[]): number =>
  [...around.keys()].filter((way) => keys.includes(nameOfWay(way))).length + 1

function linkWays(element: Element): string[] {
  const href = element.getAttribute('href')
  const title = element.getAttribute('title') ?? ''
  if (element.localName !== 'a') return []
  if (href === null) return title === '' ? [] : [`${LOOK} title ${title}`]
  return isAllowedLinkHref(href) ? [`${LINK} ${href} ${title}`] : []
}

function attributeWays(element: Element): string[] {
  const name = element.localName
  const support = EDITOR_ELEMENTS[name] ?? 'kept'
  if (support === 'picture' || support === 'embed') return []
  return Object.entries(EDITOR_ATTRIBUTES['*'] ?? {}).flatMap(([attribute, lost]) => {
    const value = element.getAttribute(attribute)?.trim()
    return !value || lost === 'anchor' || (lost === 'look' && support === 'table')
      ? []
      : [`richtext.loss.format.${lost} ${STANDS_FOR[name] ?? name} ${value}`]
  })
}

function formatWays(element: Element, around: Ways): string[] {
  const name = element.localName
  const support = EDITOR_ELEMENTS[name]
  const format = FORMAT_OF[name]
  if (support === 'small' || support === 'definitionList' || support === 'caption')
    return [`richtext.loss.format.${support}`]
  if (format === undefined || name === 'a' || (name === 'code' && around.has(FORMAT_OF.pre ?? ''))) return []
  if (name === 'ul' || name === 'ol') return [`${format} ${nested(around, [FORMAT_OF.ul, FORMAT_OF.ol])}`]
  return [name === 'blockquote' ? `${format} ${nested(around, [format])}` : format]
}

function waysReader(): (element: Element) => Ways {
  const known = new Map<Element, Ways>()
  const read = (element: Element): Ways => {
    const seen = known.get(element)
    if (seen) return seen
    const around: Ways = element.parentElement ? read(element.parentElement) : new Map<string, Element>()
    const ways = new Map(around)
    for (const way of [...formatWays(element, around), ...linkWays(element), ...attributeWays(element)])
      if (!ways.has(way)) ways.set(way, element)
    known.set(element, ways)
    return ways
  }
  return read
}

/**
 * The ways the words of `from` are shown and those of `to` are not, one for each element that shows them so. `partner`
 * leads from a character to its place in `to`, to -1 where it is gone, or to undefined where it is not compared.
 */
export function lostWays(from: Characters, to: Characters, partner: (at: number) => number | undefined): string[] {
  const waysFrom = waysReader()
  const waysTo = waysReader()
  const compared = new Map<Element, Set<Element | null>>()
  const lost = new Map<string, Set<Element>>()
  from.at.forEach((element, i) => {
    const found = partner(i)
    if (found === undefined) return
    const place = to.at[found] ?? null
    const seen = compared.get(element) ?? new Set()
    if (seen.has(place)) return
    compared.set(element, seen.add(place))
    const kept = place === null ? null : waysTo(place)
    for (const [way, owner] of waysFrom(element))
      if (!kept?.has(way)) lost.set(way, (lost.get(way) ?? new Set()).add(owner))
  })
  return [...lost].flatMap(([way, owners]) => Array.from(owners, () => way))
}

/** Leads from each character of `text` to its place in `rows`, the same text with bars between the cells of its tables; -1 where they differ. */
export function inOrder(text: string, rows: string): (at: number) => number {
  let next = 0
  const partners = Array.from({ length: text.length }, (_, i) => {
    while (rows[next] === BAR && text[i] !== BAR) next++
    return rows[next] === text[i] ? next++ : -1
  })
  return (at) => partners[at] ?? -1
}

const SEEN_EMPTY = 'h1, h2, h3, h4, h5, h6, blockquote, pre, ul, ol, hr'

/** What elements without words stand for in `body`: rules, the headings, lists, quotes and code blocks that show without them, links and their attributes. */
export function wordlessWays(body: Element): string[] {
  const read = waysReader()
  const empty = [...body.querySelectorAll(`${SEEN_EMPTY}, a[href], [class], [lang], [dir]`)].filter(
    (element) => (element.textContent ?? '').trim() === '' && !element.querySelector('img'),
  )
  return empty.flatMap((element) => [
    ...(element.matches(SEEN_EMPTY)
      ? formatWays(element, element.parentElement ? read(element.parentElement) : new Map())
      : []),
    ...linkWays(element),
    ...attributeWays(element),
  ])
}
