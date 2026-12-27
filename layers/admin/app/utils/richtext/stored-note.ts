import { parseRichtextLinkHref } from '#kestrel-core/app/utils/richtext-links'
import type { Translate } from '../../actions/types'
import { joinTexts, partsOf, type DisplayText, type FailureParts } from '../display-text'
import type { LostPicture, RichtextLoss } from '../richtext-loss'
import type { CleanedPart } from './cleaned-content'
import { beyond, NO_LOSS, removesAnything, together } from './gone-content'
import type { TextLink } from './link-url'

/** Whether the text is as stored, was edited and still has all its words, was edited otherwise, or cannot be edited here. */
export type StoredTextState = 'stored' | 'edited' | 'reworded' | 'viewed'

/** The blocks or the list a text is in, which a save sends as a whole. */
export interface TextHolder {
  /** What the server takes out of the text with every save that sends it. */
  cleaning: RichtextLoss
  /** Names what a change has to touch before a save sends the text; absent when the next save does. */
  after?: string
}

const NAMED = 5
const LONGEST = 40

const short = (text: string): string => (text.length > LONGEST ? `${text.slice(0, LONGEST)}…` : text)
/** The words for `n` of something that `key` names under `richtext.loss.`, in the number that fits. */
export const counted = (t: Translate, key: string, n: number, values: Record<string, string> = {}): string =>
  t(`richtext.loss.${key}_${n === 1 ? 'one' : 'other'}`, { n, ...values }).replace(/^(\d+) /, '$1\u00a0')
const words = (texts: readonly string[]): string[] => texts.filter((text) => text !== '')
const quoted = (t: Translate, text: string): string => t('richtext.loss.linkText', { text: short(text) })

function listed(texts: readonly string[]): string {
  const shown = [...new Set(texts)]
  return [...shown.slice(0, NAMED), ...(shown.length > NAMED ? ['…'] : [])].join(', ')
}

function linkedPicture(t: Translate, { alt, link = '' }: LostPicture): string {
  const picture = alt === '' ? t('richtext.loss.withoutAlt') : quoted(t, alt)
  return parseRichtextLinkHref(link)
    ? t('richtext.loss.pictureLinkInternal', { picture })
    : t('richtext.loss.pictureLink', { picture, address: short(link) })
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
  return [...new Set(loss.formats)]
    .map((key) => (key.startsWith('richtext.heading') ? t(key).replace(/ /g, '\u00a0') : t(key)))
    .join(', ')
}

const linkName = (t: Translate, { text, address }: TextLink): string =>
  t('richtext.loss.linkAddress', {
    link: text === '' ? t('richtext.loss.withoutText') : quoted(t, text),
    address: short(address),
  })

function cleanedItems(t: Translate, cleaned: readonly CleanedPart[]): string[] {
  const embeds = cleaned.flatMap((part) => (part.kind === 'embed' ? [part.address] : []))
  const names = cleaned.flatMap((part) => (part.kind === 'other' ? [part.name] : []))
  const scripts = cleaned.filter(({ kind }) => kind === 'script').length
  const embedded = embeds.some((address) => address !== undefined)
    ? counted(t, 'embed', embeds.length, {
        names: listed(
          embeds.map((address) => (address === undefined ? t('richtext.loss.withoutAddress') : short(address))),
        ),
      })
    : counted(t, 'embedUnnamed', embeds.length)
  return [
    ...(embeds.length ? [embedded] : []),
    ...(scripts ? [counted(t, 'script', scripts)] : []),
    ...(names.length ? [t('richtext.loss.markup', { names: listed(names.map(short)) })] : []),
    ...(cleaned.some(({ kind }) => kind === 'cut') ? [t('richtext.loss.cut')] : []),
  ]
}

/** What goes from a stored text in a few words, to name it beside its place. */
export const removedItems = (t: Translate, loss: RichtextLoss): string =>
  [
    ...(loss.pictures.length ? [pictures(t, loss.pictures)] : []),
    ...(loss.tables ? [counted(t, 'table', loss.tables)] : []),
    ...(loss.formats.length ? [t('richtext.loss.formatItem', { formats: formats(t, loss) })] : []),
    ...(loss.alignment ? [t('richtext.loss.aligned')] : []),
    ...(loss.links.length
      ? [counted(t, 'link', loss.links.length, { names: listed(loss.links.map((link) => linkName(t, link))) })]
      : []),
    ...(loss.anchors ? [counted(t, 'anchor', loss.anchors)] : []),
    ...cleanedItems(t, loss.cleaned),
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

function joined(blocks: readonly FailureParts[]): DisplayText {
  return blocks.length === 1 ? joinTexts(blocks) : { ...partsOf(joinTexts(blocks)), blocks }
}

const withLastFix = (texts: readonly string[], fix?: string): FailureParts[] =>
  texts.map((message, i) => ({ message, ...(fix !== undefined && i === texts.length - 1 ? { fix } : {}) }))

function viewedNote(t: Translate, loss: RichtextLoss): { title: string; text: DisplayText } {
  const items = removedItems(t, { ...loss, alignment: false })
  return {
    title: t(items ? 'richtext.loss.titleViewed' : 'richtext.loss.title'),
    text: joined(
      withLastFix([
        ...(items ? [t('richtext.loss.viewed', { items })] : []),
        ...(loss.tables ? [counted(t, 'rowsViewed', loss.tables)] : []),
        ...(loss.alignment ? [t('richtext.loss.alignment')] : []),
      ]),
    ),
  }
}

function editorBlocks(t: Translate, loss: RichtextLoss, state: StoredTextState): FailureParts[] {
  const stored = state === 'stored'
  const wordsStay = state === 'reworded' ? [] : [t('richtext.loss.wordsStay')]
  const onlyFormats =
    loss.formats.length > 0 && loss.pictures.length + loss.tables + loss.anchors + loss.links.length === 0
  return withLastFix(
    [
      ...(onlyFormats
        ? [
            [
              t(`richtext.loss.formats.${stored ? 'stored' : 'edited'}`, { formats: formats(t, loss) }),
              t('richtext.loss.cause.formats'),
              ...wordsStay,
            ].join(' '),
          ]
        : []),
      ...(removesAnything(loss) && !onlyFormats ? [goneText(t, loss, stored)] : []),
      ...(loss.tables && state !== 'reworded' ? [counted(t, 'rows', loss.tables)] : []),
      ...(loss.links.length
        ? [[counted(t, 'link.cause', loss.links.length), ...(loss.tables ? [] : wordsStay)].join(' ')]
        : []),
    ],
    fixFor(t, loss, stored),
  )
}

const needsPlace = (loss: RichtextLoss): boolean => removesAnything({ ...loss, links: [], alignment: false })

/** What to do about the `losses` of all texts of an entry the server takes something out of, in one line; undefined where that is nothing. `blocks` says whether the entry has any. */
export function cleanedFix(t: Translate, losses: readonly RichtextLoss[], blocks = true): string | undefined {
  const all = together(losses)
  if (!needsPlace(all)) return all.links.length > 0 ? counted(t, 'link.fix', all.links.length) : undefined
  return t(`cleaned.fix.${all.links.length > 0 ? 'both' : 'other'}${blocks ? '' : 'Elsewhere'}`)
}

function textFix(t: Translate, loss: RichtextLoss, blocks: boolean): string | undefined {
  const fixes = [
    ...(loss.links.length ? [counted(t, 'link.fix', loss.links.length)] : []),
    ...(needsPlace(loss) ? [t(`cleaned.fix.${blocks ? 'other' : 'otherElsewhere'}`)] : []),
  ]
  return fixes.length ? fixes.join(' ') : undefined
}

function cleanedBlocks(
  t: Translate,
  loss: RichtextLoss,
  state: StoredTextState,
  holder: TextHolder | undefined,
  { blocks, alone }: { blocks: boolean; alone: boolean },
): FailureParts[] {
  if (!removesAnything(loss)) return []
  const items = removedItems(t, loss)
  const after = state === 'stored' ? holder?.after : undefined
  const gone =
    after === undefined
      ? t(`richtext.loss.gone.${state === 'stored' && !holder ? 'stored' : 'edited'}`, { items })
      : t('removal.gone.after', { items, after })
  const fix = textFix(t, loss, blocks)
  return [
    {
      message: `${gone}${alone ? '' : ` ${t('ask.removal.cause.cleaned')}`}${anchorEffect(t, loss)}`,
      ...(fix === undefined ? {} : { fix }),
    },
  ]
}

function titleOf(
  kept: RichtextLoss | null,
  cleaned: RichtextLoss,
): 'titleCleaned' | 'titleContent' | 'title' | 'titleAnchors' | 'titleLinks' {
  if (kept === null) return 'titleCleaned'
  if (kept.pictures.length + kept.tables > 0) return 'titleContent'
  if (removesAnything(kept.formats.length ? { ...cleaned, alignment: false } : cleaned)) return 'titleCleaned'
  return kept.formats.length ? 'title' : kept.anchors ? 'titleAnchors' : 'titleLinks'
}

/**
 * What the editor with this `loss` cannot keep of a stored text, in the words of an editor, and the heading above it. A
 * text with a `holder` loses what the server takes out although nobody changed the text itself. `blocks` says whether the
 * entry has any.
 */
export function storedNote(
  t: Translate,
  loss: RichtextLoss,
  state: StoredTextState,
  holder?: TextHolder,
  blocks = true,
): { title: string; text: DisplayText } {
  if (state === 'viewed') return viewedNote(t, loss)
  const cleaned =
    state === 'stored' && holder ? holder.cleaning : { ...NO_LOSS, alignment: loss.alignment, cleaned: loss.cleaned }
  const own = beyond(loss, cleaned)
  const kept = removesAnything(own) ? own : null
  return {
    title: t(`richtext.loss.${titleOf(kept, cleaned)}`),
    text: joined([
      ...(kept ? editorBlocks(t, kept, state) : []),
      ...cleanedBlocks(t, cleaned, state, holder, { blocks, alone: kept === null }),
    ]),
  }
}
