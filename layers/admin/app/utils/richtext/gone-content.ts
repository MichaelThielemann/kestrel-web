import type { LostPicture, RichtextLoss } from '../richtext-loss'
import { richtextPlainText } from '../revision-word-diff'
import { charactersOf, inOrder, lostWays, nameOfWay, wordlessWays } from './format-places'
import { numberingLost } from './list-numbering'
import { CELL_SEPARATOR } from './unfold'

/** Nothing is lost. */
export const NO_LOSS: RichtextLoss = {
  pictures: [],
  tables: 0,
  anchors: 0,
  formats: [],
  alignment: false,
  links: [],
  cleaned: [],
}

/** The body `html` reads as. */
export const bodyOf = (html: string): HTMLElement => new DOMParser().parseFromString(html, 'text/html').body

function picturesOf(body: HTMLElement): LostPicture[] {
  return Array.from(body.querySelectorAll('img'), (picture) => {
    const link = picture.closest('a[href]')?.getAttribute('href')
    return { alt: (picture.getAttribute('alt') ?? '').trim(), ...(link ? { link } : {}) }
  })
}

/** The entries of `all` beyond those of `some`, one by one. */
export function without<T>(all: readonly T[], some: readonly T[]): T[] {
  const left = some.map((entry) => JSON.stringify(entry))
  return all.filter((entry) => {
    const at = left.indexOf(JSON.stringify(entry))
    if (at < 0) return true
    left.splice(at, 1)
    return false
  })
}

const ANCHOR = '[id]:not([id=""])'

/** The pictures, tables and anchors `body` holds more than `other`. */
export function objectsBeyond(
  body: HTMLElement,
  other: HTMLElement,
): Pick<RichtextLoss, 'pictures' | 'tables' | 'anchors'> {
  const more = (selector: string): number =>
    Math.max(0, body.querySelectorAll(selector).length - other.querySelectorAll(selector).length)
  return { pictures: without(picturesOf(body), picturesOf(other)), tables: more('table'), anchors: more(ANCHOR) }
}

/** The pictures, tables, anchors and formats of `stored` that `written`, what the editor makes of it, does not have. */
export function goneFrom(stored: HTMLElement, written: HTMLElement): RichtextLoss {
  const from = charactersOf(stored)
  const to = charactersOf(written)
  return {
    ...NO_LOSS,
    ...objectsBeyond(stored, written),
    formats: [
      ...lostWays(from, to, inOrder(from.text, to.text)),
      ...without(wordlessWays(stored), wordlessWays(written)),
      ...without(numberingLost(stored), numberingLost(written)),
    ].map(nameOfWay),
  }
}

const lettersOf = (html: string): string =>
  richtextPlainText(html).replaceAll(CELL_SEPARATOR.trim(), '').replace(/\s+/g, '')

/** Whether `after` still has every word of the text `before` in its order, whatever was added. */
export function keepsWords(before: string, after: string): boolean {
  const letters = lettersOf(before)
  let kept = 0
  for (const letter of lettersOf(after).split('')) if (letter === letters[kept]) kept++
  return kept === letters.length
}

/** Whether a save of the edited text takes something out of storage. */
export function removesAnything(loss: RichtextLoss): boolean {
  return (
    loss.alignment ||
    loss.pictures.length + loss.tables + loss.anchors + loss.formats.length + loss.links.length + loss.cleaned.length >
      0
  )
}

/** What `all` loses more than `some`. */
export function beyond(all: RichtextLoss, some: RichtextLoss): RichtextLoss {
  return {
    pictures: without(all.pictures, some.pictures),
    tables: Math.max(0, all.tables - some.tables),
    anchors: Math.max(0, all.anchors - some.anchors),
    formats: without(all.formats, some.formats),
    alignment: all.alignment && !some.alignment,
    links: without(all.links, some.links),
    cleaned: without(all.cleaned, some.cleaned),
  }
}

/** What both `one` and `other` lose. */
export const inBoth = (one: RichtextLoss, other: RichtextLoss): RichtextLoss => beyond(one, beyond(one, other))

/** Everything `losses` lose. */
export function together(losses: readonly RichtextLoss[]): RichtextLoss {
  return {
    pictures: losses.flatMap(({ pictures }) => pictures),
    tables: losses.reduce((sum, { tables }) => sum + tables, 0),
    anchors: losses.reduce((sum, { anchors }) => sum + anchors, 0),
    formats: losses.flatMap(({ formats }) => formats),
    alignment: losses.some(({ alignment }) => alignment),
    links: losses.flatMap(({ links }) => links),
    cleaned: losses.flatMap(({ cleaned }) => cleaned),
  }
}
