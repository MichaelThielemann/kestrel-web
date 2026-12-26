import { parseRichtextLinkHref } from '#kestrel-core/app/utils/richtext-links'
import type { Translate } from '../../actions/types'
import { joinTexts, partsOf, type DisplayText } from '../display-text'
import type { LostPicture, RichtextLoss } from '../richtext-loss'

/** Whether the text is as stored, was edited and still has all its words, was edited otherwise, or cannot be edited here. */
export type StoredTextState = 'stored' | 'edited' | 'reworded' | 'viewed'

const NAMED = 5
const LONGEST = 40

const short = (text: string): string => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text)
const counted = (t: Translate, key: string, n: number, values: Record<string, string> = {}): string => t(`richtext.loss.${key}_${n === 1 ? 'one' : 'other'}`, { n, ...values }).replace(/^(\d+) /, '$1\u00a0')
const words = (texts: readonly string[]): string[] => texts.filter((text) => text !== '')

function named(t: Translate, texts: readonly string[]): string {
  const shown = [...new Set(words(texts))]
  return `${shown.slice(0, NAMED).map((text) => t('richtext.loss.linkText', { text: short(text) })).join(', ')}${shown.length > NAMED ? ', …' : ''}`
}

function linkedPicture(t: Translate, { alt, link = '' }: LostPicture): string {
  const picture = alt === '' ? t('richtext.loss.withoutAlt') : t('richtext.loss.linkText', { text: short(alt) })
  return parseRichtextLinkHref(link) ? t('richtext.loss.pictureLinkInternal', { picture }) : t('richtext.loss.pictureLink', { picture, address: short(link) })
}

function pictures(t: Translate, all: readonly LostPicture[]): string {
  const linked = all.filter(({ link }) => link !== undefined)
  const plain = all.filter(({ link }) => link === undefined).map(({ alt }) => alt)
  const unnamed = plain.length - words(plain).length
  if (unnamed === all.length) return counted(t, 'pictureUnnamed', unnamed)
  const shown = [...new Set(linked.map((picture) => linkedPicture(t, picture)))]
  const names = [
    ...shown.slice(0, NAMED),
    ...(shown.length > NAMED ? ['…'] : []),
    ...(words(plain).length ? [named(t, plain)] : []),
    ...(unnamed ? [t('richtext.loss.unnamed', { n: unnamed })] : []),
  ]
  return counted(t, 'picture', all.length, { names: names.join(', ') })
}

function formats(t: Translate, loss: RichtextLoss): string {
  return [...new Set(loss.formats)].map((key) => (key.startsWith('richtext.heading') ? t(key).replace(/ /g, '\u00a0') : t(key))).join(', ')
}

const links = (t: Translate, loss: RichtextLoss): string[] => (loss.links.length ? [counted(t, words(loss.links).length ? 'linkItem' : 'linkUnnamed', loss.links.length, { names: named(t, loss.links) })] : [])

const gone = (t: Translate, loss: RichtextLoss, more: readonly string[] = []): string => [
  ...(loss.pictures.length ? [pictures(t, loss.pictures)] : []),
  ...(loss.tables ? [counted(t, 'table', loss.tables)] : []),
  ...(loss.formats.length ? [t('richtext.loss.formatItem', { formats: formats(t, loss) })] : []),
  ...more,
  ...(loss.anchors ? [counted(t, 'anchor', loss.anchors)] : []),
].join(', ')

/** What goes from a stored text in a few words, to name it beside its place. */
export function removedItems(t: Translate, loss: RichtextLoss): string {
  return gone(t, loss, links(t, loss))
}

function anchorEffect(t: Translate, loss: RichtextLoss): string {
  return loss.anchors ? ` ${t('richtext.loss.anchorEffect')}` : ''
}

function goneText(t: Translate, loss: RichtextLoss, stored: boolean): string {
  return `${t(`richtext.loss.gone.${stored ? 'stored' : 'edited'}`, { items: gone(t, loss) })}${anchorEffect(t, loss)}`
}

function fixFor(t: Translate, loss: RichtextLoss, stored: boolean): string | undefined {
  const { length } = loss.pictures
  if (!stored) return t('richtext.loss.keep.fix')
  return length > 0 ? t(`richtext.paste.picture.fix_${length === 1 ? 'one' : 'other'}`) : undefined
}

function joined(texts: readonly string[], fix?: string): DisplayText {
  const blocks = texts.map((message, i) => ({ message, ...(fix !== undefined && i === texts.length - 1 ? { fix } : {}) }))
  return blocks.length === 1 ? joinTexts(blocks) : { ...partsOf(joinTexts(blocks)), blocks }
}

function viewedNote(t: Translate, loss: RichtextLoss): { title: string, text: DisplayText } {
  const items = removedItems(t, loss)
  return {
    title: t(items ? 'richtext.loss.titleViewed' : 'richtext.loss.title'),
    text: joined([
      ...(items ? [t('richtext.loss.viewed', { items })] : []),
      ...(loss.tables ? [counted(t, 'rowsViewed', loss.tables)] : []),
      ...(loss.alignment ? [t('richtext.loss.alignment')] : []),
    ]),
  }
}

/** What the editor with this `loss` cannot keep of a stored text, in the words of an editor, and the heading above it. */
export function storedNote(t: Translate, loss: RichtextLoss, state: StoredTextState): { title: string, text: DisplayText } {
  if (state === 'viewed') return viewedNote(t, loss)
  const stored = state === 'stored'
  const content = loss.pictures.length + loss.tables + loss.anchors > 0
  const formatted = loss.formats.length > 0 && !content
  const wordsStay = state === 'reworded' ? [] : [t('richtext.loss.wordsStay')]
  const texts = [
    ...(content ? [goneText(t, loss, stored)] : []),
    ...(loss.tables && state !== 'reworded' ? [counted(t, 'rows', loss.tables)] : []),
    ...(formatted ? [[t(stored ? 'richtext.loss.formats' : 'richtext.loss.formatsEdited', { formats: formats(t, loss) }), ...wordsStay].join(' ')] : []),
    ...(loss.alignment ? [t('richtext.loss.alignment')] : []),
    ...(loss.links.length ? [[counted(t, stored ? 'links' : 'linksEdited', loss.links.length, { links: named(t, loss.links) }), ...(formatted ? [] : wordsStay)].join(' ')] : []),
  ]
  const title = loss.pictures.length + loss.tables > 0 ? 'titleContent' : loss.formats.length || loss.alignment ? 'title' : loss.anchors ? 'titleAnchors' : 'titleLinks'
  return { title: t(`richtext.loss.${title}`), text: joined(texts, content ? fixFor(t, loss, stored) : undefined) }
}
