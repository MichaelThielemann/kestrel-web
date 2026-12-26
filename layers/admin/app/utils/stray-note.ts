import { boundaryCast } from '#kestrel/cast'
import type { Translate } from '../actions/types'
import { excerptOf, richtextWords } from './block-tree'
import type { DisplayText } from './display-text'
import { inFormOrder, placeName, type GapSchema } from './gap-places'
import { humanizeFieldName } from './humanize'
import { readableBlocks, readableValue, type ReadableContext } from './readable-values'
import { hasContent, type StrayValue } from './stray-values'
import { pluralRule } from './validation-text'

/** A value without a field, apart from where it stands. */
export type StrayPart = Pick<StrayValue, 'name' | 'kind' | 'value' | 'within'>

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MARKUP = /^\s*<[a-z][^>]*>/i

const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value)

/** The ids of files or entries `parts` hold, to look their names up. */
export const strayIds = (parts: readonly StrayPart[]): string[] => [...new Set(parts.flatMap(({ value }) => (Array.isArray(value) ? boundaryCast<unknown[]>(value, 'json') : [value])).filter(isId))]

/** The name of the file or entry `id` stands for; undefined while it is not known. */
export type StrayTitle = (id: string) => string | undefined

function kindOf(t: Translate, lang: string, value: unknown, titleOf?: StrayTitle): string {
  if (typeof value === 'boolean') return t(value ? 'field.boolean.yes' : 'field.boolean.no')
  if (typeof value === 'number') return String(value)
  if (isId(value)) return titleOf?.(value) ?? t('stray.reference')
  if (Array.isArray(value)) return t(`stray.entries_${pluralRule(lang, value.length)}`, { n: value.length })
  return t('stray.several')
}

/** What a person calls `part`, with the way to it where it lies deeper in a value. */
export const strayLabel = (t: Translate, { name, within }: Pick<StrayPart, 'name' | 'within'>): string =>
  (within.length === 0 ? [name] : within).map((step) => (typeof step === 'number' ? t('gaps.row', { n: step + 1 }) : step === 'hidden' ? t('stray.hidden') : humanizeFieldName(step))).join(' › ')

/** `value` beside the `name` of what holds it: a text shortened and without its tags, anything else in words. */
export function namedValue(t: Translate, lang: string, name: string, value: unknown, titleOf?: StrayTitle): string {
  if (typeof value !== 'string' || isId(value)) return t('stray.item', { name, value: kindOf(t, lang, value, titleOf) })
  const text = (MARKUP.test(value) ? richtextWords(value) : value).replace(/\s+/g, ' ').trim()
  return t('stray.text', { name, text: excerptOf(text) })
}

function strayItem(t: Translate, lang: string, part: StrayPart, titleOf?: StrayTitle): string {
  const { kind, value } = part
  const label = strayLabel(t, part)
  const blocks = kind !== 'slot' ? 0 : Array.isArray(value) ? value.length : 1
  if (blocks > 0) return t('stray.item', { name: label, value: t(`stray.blocks_${pluralRule(lang, blocks)}`, { n: blocks }) })
  if (value === undefined) return t('stray.item', { name: label, value: t('stray.unknown') })
  if (!hasContent(part)) return t('stray.item', { name: label, value: t('stray.empty') })
  return namedValue(t, lang, label, value, titleOf)
}

/** What goes from one place, to name it beside that place. */
export const strayItems = (t: Translate, lang: string, parts: readonly StrayPart[], titleOf?: StrayTitle): string => parts.map((part) => strayItem(t, lang, part, titleOf)).join(', ')

/** What goes from one block or row, or that block itself where its type is `gone`. */
export interface StrayPlace {
  holder: string
  gone: boolean
  place: string
  items: string
}

/** The places in `document` that hold `strays`, from top to bottom as the form shows them. */
export function strayPlaces(t: Translate, lang: string, strays: readonly StrayValue[], document: Readonly<Record<string, unknown>>, schema: GapSchema, titleOf?: StrayTitle): StrayPlace[] {
  return inFormOrder([...new Set(strays.map(({ holder }) => holder))], (holder) => holder, document, schema, lang, t).map((holder) => {
    const parts = strays.filter((stray) => stray.holder === holder)
    return { holder, gone: parts.some(({ kind }) => kind === 'type'), place: placeName(holder, document, schema, lang, t), items: strayItems(t, lang, parts, titleOf) }
  })
}

/** One of `strayPlaces` as a line of a list. */
export const strayLine = (t: Translate, { gone, place, items }: StrayPlace): string => (gone ? place : t('stray.place', { place, items }))

/** The whole value as text, to read it and copy it before it goes. */
export function strayCopy(part: StrayPart, context: ReadableContext): string {
  if (part.kind === 'type') return readableBlocks([part.value], context)
  return part.kind === 'slot' ? readableBlocks(part.value, context) : readableValue(part.value, context)
}

/**
 * The heading and the text of the notice at the block, the row or the field that holds `parts`. `after` names what a
 * change has to touch first; absent when the next save sends them. `viewed`: nothing can be changed here, which leaves the cause.
 * `field`: the label of the field whose value holds the parts.
 */
export function strayNote(t: Translate, lang: string, parts: readonly StrayPart[], { atBlock, after, viewed = false, field }: { atBlock: boolean, after?: string, viewed?: boolean, field?: string }): { title: string, text: DisplayText } {
  if (parts.some(({ kind }) => kind === 'type')) {
    const message = t('stray.type.text')
    return viewed ? { title: t('stray.type.titleViewed'), text: message } : { title: t(after === undefined ? 'stray.type.title.edited' : 'stray.type.title.stored'), text: { message, fix: t('stray.type.fixHere') } }
  }
  const plural = pluralRule(lang, parts.length)
  const title = field === undefined ? t(`stray.title_${plural}`) : t('stray.title_field', { field })
  if (viewed) return { title, text: t(atBlock ? `stray.viewed.block_${plural}` : `stray.viewed.row_${plural}`) }
  const gone = after === undefined ? t(`stray.gone.edited_${plural}`) : t(`stray.gone.stored_${plural}`, { after })
  const cause = t(atBlock ? `stray.cause.block_${plural}` : `stray.cause.row_${plural}`)
  return { title, text: { message: `${gone} ${cause}`, fix: t('stray.fix') } }
}
