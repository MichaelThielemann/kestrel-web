import { parseRichtextLinkHref } from '#kestrel-core/app/utils/richtext-links'
import type { Translate } from '../../actions/types'
import { joinTexts, partsOf, type DisplayText } from '../display-text'
import type { LostPicture, RichtextLoss } from '../richtext-loss'
import { removesAnything } from './gone-content'
import type { TextLink } from './link-url'

/** Whether the text is as stored, was edited and still has all its words, was edited otherwise, or cannot be edited here. */
export type StoredTextState = 'stored' | 'edited' | 'reworded' | 'viewed'

const NAMED = 5
const LONGEST = 40

const short = (text: string): string => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text)
const counted = (t: Translate, key: string, n: number, values: Record<string, string> = {}): string => t(`richtext.loss.${key}_${n === 1 ? 'one' : 'other'}`, { n, ...values }).replace(/^(\d+) /, '$1\u00a0')
const words = (texts: readonly string[]): string[] => texts.filter((text) => text !== '')
const quoted = (t: Translate, text: string): string => t('richtext.loss.linkText', { text: short(text) })

function listed(texts: readonly string[]): string {
  const shown = [...new Set(texts)]
  return [...shown.slice(0, NAMED), ...(shown.length > NAMED ? ['…'] : [])].join(', ')
}

function linkedPicture(t: Translate, { alt, link = '' }: LostPicture): string {
  const picture = alt === '' ? t('richtext.loss.withoutAlt') : quoted(t, alt)
  return parseRichtextLinkHref(link) ? t('richtext.loss.pictureLinkInternal', { picture }) : t('richtext.loss.pictureLink', { picture, address: short(link) })
}

function pictures(t: Translate, all: readonly LostPicture[]): string {
  const linked = all.filter(({ link }) => link !== undefined)
  const plain = all.filter(({ link }) => link === undefined).map(({ alt }) => alt)
  const unnamed = plain.length - words(plain).length
  if (unnamed === all.length) return counted(t, 'pictureUnnamed', unnamed)
  const names = [
    ...(linked.length ? [listed(linked.map((picture) => linkedPicture(t, picture)))] : []),
    ...(words(plain).length ? [listed(words(plain).map((alt) => quoted(t, alt)))] : []),
    ...(unnamed ? [t('richtext.loss.unnamed', { n: unnamed })] : []),
  ]
  return counted(t, 'picture', all.length, { names: names.join(', ') })
}

function formats(t: Translate, loss: RichtextLoss): string {
  return [...new Set(loss.formats)].map((key) => (key.startsWith('richtext.heading') ? t(key).replace(/ /g, '\u00a0') : t(key))).join(', ')
}

const linkName = (t: Translate, { text, address }: TextLink): string => t('richtext.loss.linkAddress', { link: text === '' ? t('richtext.loss.withoutText') : quoted(t, text), address: short(address) })

/** What goes from a stored text in a few words, to name it beside its place. */
export const removedItems = (t: Translate, loss: RichtextLoss): string => [
  ...(loss.pictures.length ? [pictures(t, loss.pictures)] : []),
  ...(loss.tables ? [counted(t, 'table', loss.tables)] : []),
  ...(loss.formats.length ? [t('richtext.loss.formatItem', { formats: formats(t, loss) })] : []),
  ...(loss.links.length ? [counted(t, 'link', loss.links.length, { names: listed(loss.links.map((link) => linkName(t, link))) })] : []),
  ...(loss.anchors ? [counted(t, 'anchor', loss.anchors)] : []),
].join(', ')

function anchorEffect(t: Translate, loss: RichtextLoss): string {
  return loss.anchors ? ` ${t('richtext.loss.anchorEffect')}` : ''
}

function goneText(t: Translate, loss: RichtextLoss, stored: boolean): string {
  const only = loss.anchors > 0 && loss.pictures.length + loss.tables + loss.links.length === 0
  const cause = only ? ` ${t(`richtext.loss.cause_${loss.anchors + loss.formats.length === 1 ? 'one' : 'other'}`)}` : ''
  return `${t(`richtext.loss.gone.${stored ? 'stored' : 'edited'}`, { items: removedItems(t, loss) })}${cause}${anchorEffect(t, loss)}`
}

function fixFor(t: Translate, loss: RichtextLoss, stored: boolean): string | undefined {
  const { pictures, tables, anchors, formats, links } = loss
  if (!stored && pictures.length + tables + anchors + formats.length > 0) return t('richtext.loss.keep.fix')
  const fixes = [
    ...(pictures.length ? [t(`richtext.paste.picture.fix_${pictures.length === 1 ? 'one' : 'other'}`)] : []),
    ...(links.length ? [counted(t, 'link.fix', links.length)] : []),
  ]
  return fixes.length ? fixes.join(' ') : undefined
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
  const wordsStay = state === 'reworded' ? [] : [t('richtext.loss.wordsStay')]
  const onlyFormats = loss.formats.length > 0 && loss.pictures.length + loss.tables + loss.anchors + loss.links.length === 0
  const texts = [
    ...(onlyFormats ? [[t(`richtext.loss.formats.${stored ? 'stored' : 'edited'}`, { formats: formats(t, loss) }), t('richtext.loss.cause.formats'), ...wordsStay].join(' ')] : []),
    ...(removesAnything(loss) && !onlyFormats ? [goneText(t, loss, stored)] : []),
    ...(loss.tables && state !== 'reworded' ? [counted(t, 'rows', loss.tables)] : []),
    ...(loss.links.length ? [[counted(t, 'link.cause', loss.links.length), ...(loss.tables ? [] : wordsStay)].join(' ')] : []),
    ...(loss.alignment ? [t('richtext.loss.alignment')] : []),
  ]
  const title = loss.pictures.length + loss.tables > 0 ? 'titleContent' : loss.formats.length || loss.alignment ? 'title' : loss.anchors ? 'titleAnchors' : 'titleLinks'
  return { title: t(`richtext.loss.${title}`), text: joined(texts, fixFor(t, loss, stored)) }
}
