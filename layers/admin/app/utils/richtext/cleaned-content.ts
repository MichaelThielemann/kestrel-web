import {
  HTML_ALLOWED_ATTRIBUTES,
  HTML_ALLOWED_TAGS,
  normalizeHtmlAttributes,
} from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'
import type { RichtextLoss } from '../richtext-loss'
import { selectorOf } from './editor-support'
import { NO_LOSS, removesAnything, together } from './gone-content'
import { droppedLinks } from './link-url'
import { numberingLost } from './list-numbering'

/**
 * A part of a stored text that the server takes out whenever it stores the text, changed or not: a script or an event
 * handler, embedded content, the words after a tag that never ends (`cut`), or any other element or attribute by its name.
 */
export type CleanedPart =
  { kind: 'script' } | { kind: 'embed'; address?: string } | { kind: 'cut' } | { kind: 'other'; name: string }

const LOOK = 'richtext.loss.format.look'
const EMBED = `${selectorOf('embed')}, svg, math`
const WITH_WORDS = 'textarea, option, xmp'
const NUMBERING: Readonly<Record<string, string>> = { ol: 'reversed', li: 'value' }
const END = '\uE000'
const STORED: ReadonlySet<string> = new Set(HTML_ALLOWED_TAGS)

const parsed = (html: string): HTMLElement => new DOMParser().parseFromString(`<body>${html}`, 'text/html').body
const isStoredOn = (tag: string, name: string): boolean =>
  [HTML_ALLOWED_ATTRIBUTES[tag], HTML_ALLOWED_ATTRIBUTES['*']].some((names) => names?.includes(name) === true)

function embedOf(element: Element): CleanedPart {
  const address = [element, ...element.querySelectorAll('source')]
    .flatMap((part) => part.getAttribute('src') ?? part.getAttribute('data') ?? [])
    .find((value) => value.trim() !== '')
  return { kind: 'embed', ...(address === undefined ? {} : { address: address.trim() }) }
}

function lookOf(element: Element): Pick<RichtextLoss, 'alignment' | 'formats'> {
  const properties = element instanceof HTMLElement ? Array.from(element.style) : []
  const alignment = properties.includes('text-align')
  return { alignment, formats: alignment && properties.length === 1 ? [] : [LOOK] }
}

function lossOf(element: Element): Partial<RichtextLoss> {
  const tag = element.localName
  if (element.matches(EMBED)) return { cleaned: [embedOf(element)] }
  if (tag === 'script') return { cleaned: [{ kind: 'script' }] }
  if (tag === 'style') return { formats: [LOOK] }
  if (!STORED.has(tag)) return { cleaned: [{ kind: 'other', name: tag }] }
  const attributes = Object.fromEntries(Array.from(element.attributes, ({ name, value }) => [name, value]))
  const kept = normalizeHtmlAttributes(tag, attributes)
  const lost = Object.entries(attributes)
    .filter(([name, value]) => !isStoredOn(tag, name) || (value !== '' && !Object.hasOwn(kept, name)))
    .map(([name]) => name)
  const isPicture = tag === 'img' && lost.includes('src')
  const named = ['id', 'style', ...(tag === 'a' ? ['href'] : []), ...(isPicture ? ['src'] : []), NUMBERING[tag]]
  return {
    pictures: isPicture ? [{ alt: (element.getAttribute('alt') ?? '').trim() }] : [],
    anchors: lost.includes('id') ? 1 : 0,
    ...(lost.includes('style') ? lookOf(element) : {}),
    cleaned: lost
      .filter((name) => !named.includes(name))
      .map((name) => (name.startsWith('on') ? { kind: 'script' } : { kind: 'other', name })),
  }
}

/** What the server takes out of the stored text `html` with the next save that sends it, changed or not; null when that is nothing. */
export function cleaningLoss(html: string): RichtextLoss | null {
  if (!html.includes('<')) return null
  const body = parsed(html)
  const losses = Array.from(body.querySelectorAll('*'))
    .filter((element) => !element.parentElement?.closest(EMBED))
    .map(lossOf)
  const cut = parsed(html + END).textContent.length > body.textContent.length ? [] : [{ kind: 'cut' } as const]
  const loss = together(
    [...losses, { formats: numberingLost(body), links: droppedLinks(html), cleaned: cut }].map((part) => ({
      ...NO_LOSS,
      ...part,
    })),
  )
  return removesAnything(loss) ? loss : null
}

/** Whether the words of `html` stay when the server takes out what `loss` names. */
export function cleaningKeepsWords(html: string, { cleaned }: RichtextLoss): boolean {
  return (
    !cleaned.some(({ kind }) => kind === 'embed' || kind === 'cut') &&
    !/\S/.test(Array.from(parsed(html).querySelectorAll(WITH_WORDS), (element) => element.textContent).join(''))
  )
}
