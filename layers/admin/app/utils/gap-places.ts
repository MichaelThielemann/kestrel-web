import { boundaryCast } from '#kestrel/cast'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { BLOCKS_FIELD } from './block-fields'
import { blockTypeLabel } from './block-tree'
import { humanizeFieldName } from './humanize'
import type { Translate } from '../actions/types'
import { resolveLocalized } from './localized'
import { slotLabel } from './slot-label'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { conditionFields } from '#kestrel-core/condition'

/** How many places a notice names before it counts the rest. */
export const SHOWN = 3

/** The empty required fields of one language, as an answer lists them: JSON Pointers into the document and how many there are in all. */
export interface GapGroup {
  locale?: string
  paths: string[]
  total: number
  /** The document of this language, `null` where it is not known; absent, it is the one shown, or not known for another language. */
  document?: GapDocument
}

/** The document the pointers of gaps lead into; `null` where the caller does not have it, and then nothing is said about its values. */
export type GapDocument = Record<string, unknown> | null

/** The definitions the labels of a place come from. */
export interface GapSchema {
  fields: Record<string, SerializedField>
  blocks: readonly SerializedBlock[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The groups of the `gaps` of an answer; entries of another shape are left out. */
export function gapGroups(value: unknown): GapGroup[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry: unknown) => {
    if (!isRecord(entry) || !Array.isArray(entry.paths) || typeof entry.total !== 'number') return []
    const paths = entry.paths.filter((path): path is string => typeof path === 'string')
    return [{ paths, total: entry.total, ...(typeof entry.locale === 'string' ? { locale: entry.locale } : {}) }]
  })
}

const nodeOf = (value: unknown): BlockNode | undefined => (isRecord(value) && typeof value.type === 'string' ? boundaryCast<BlockNode>(value, 'json') : undefined)

function sharedLabel(blocks: readonly SerializedBlock[], name: string, lang: string): string | null {
  const labels = new Set(blocks.flatMap((def) => (def.fields[name] ? [resolveLocalized(def.fields[name].label, lang)] : [])))
  const [label] = labels
  return labels.size === 1 ? label ?? null : null
}

const tokensOf = (pointer: string) => pointer.split('/').slice(1).map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))

/** The label of the field `name` in the admin language, or its name in words where it has none. */
export const labelOf = (field: SerializedField | undefined, name: string, lang: string) => resolveLocalized(field?.label, lang) ?? humanizeFieldName(name)

function hidingFields(fields: Record<string, SerializedField>, name: string, holder: unknown, lang: string, inProps: boolean): string {
  const field = fields[name]
  if (!isRecord(holder) || !field?.condition) return ''
  const defaults = inProps ? Object.fromEntries(Object.entries(fields).flatMap(([key, other]) => (other.default === undefined ? [] : [[key, other.default]]))) : {}
  if (isFieldVisible(field, { ...defaults, ...holder })) return ''
  return [...new Set(conditionFields(field.condition))].map((other) => labelOf(fields[other], other, lang)).join(', ')
}

function walkPlace(pointer: string, document: GapDocument, schema: GapSchema, lang: string, t: Translate): { name: string, hiddenBy: string } {
  let hiddenBy = ''
  let inProps = false
  const tokens = tokensOf(pointer)
  const position = Number(tokens[0] || NaN)
  const defs = Object.fromEntries(schema.blocks.map((def) => [def.name, def]))
  const unnamed = (position: number) => t('editor.conflictBlockLabel', { block: t('gaps.block'), position })
  const parts = Number.isInteger(position) ? [t('gaps.row', { n: position + 1 })] : []
  let fields: Record<string, SerializedField> = parts.length ? {} : schema.fields
  let value: unknown = document
  let i = parts.length
  while (i < tokens.length) {
    const name = tokens[i] ?? ''
    const field: SerializedField | undefined = fields[name]
    const label = labelOf(field, name, lang)
    hiddenBy ||= hidingFields(fields, name, value, lang, inProps)
    value = isRecord(value) ? value[name] : undefined
    const index = Number(tokens[i + 1])
    if (tokens[i + 1] === undefined || !Number.isInteger(index)) {
      parts.push(label)
      break
    }
    const row: unknown = Array.isArray(value) ? value[index] : undefined
    i += 2
    if (field?.type !== 'blocks' && !(name === BLOCKS_FIELD && fields === schema.fields)) {
      parts.push(label, t('gaps.row', { n: index + 1 }))
      fields = boundaryCast<Record<string, SerializedField>>(field?.options?.fields ?? {}, 'json')
      value = row
      inProps = false
      continue
    }
    let node = nodeOf(row)
    const named = (entry: BlockNode | undefined, position: number) => (entry
      ? t('editor.conflictBlockLabel', { block: blockTypeLabel({ id: entry.id ?? '', type: entry.type, props: {} }, defs[entry.type], lang), position })
      : unnamed(position))
    parts.push(named(node, index + 1))
    while (tokens[i] === 'slots') {
      const slot = tokens[i + 1] ?? ''
      const at = Number(tokens[i + 2])
      const def = node ? defs[node.type] : undefined
      const held: unknown = node?.slots?.[slot]
      const slotName = (def?.slots?.length ?? 0) > 1 ? slotLabel(def, slot, lang) : null
      if (slotName !== null) parts.push(slotName)
      node = nodeOf(Array.isArray(held) ? held[at] : undefined)
      parts.push(named(node, at + 1))
      i += 3
    }
    if (tokens[i] === 'props') i += 1
    if (!node && schema.blocks.length > 0) {
      const shared = sharedLabel(schema.blocks, tokens[i] ?? '', lang)
      if (shared !== null) parts.push(shared)
      break
    }
    fields = defs[node?.type ?? '']?.fields ?? {}
    value = node?.props ?? {}
    inProps = true
  }
  return { name: parts.join(' › '), hiddenBy }
}

/**
 * The name of the place `pointer` points at in `document`, from the labels of the blocks, rows and fields on the way; one
 * that starts with a position names a row and not its list. A field `schema` does not hold reads as its name in words.
 */
export function placeName(pointer: string, document: GapDocument, schema: GapSchema, lang: string, t: Translate): string {
  return walkPlace(pointer, document, schema, lang, t).name
}

/** A place a notice names and, in an editor, leads to. */
export interface PlaceLink {
  label: string
  /** Where `label` begins in the text; absent where its first appearance after the place before is meant. */
  at?: number
  /** The JSON Pointer of the place in the document shown, or the key of a row; absent where the place cannot be gone to. */
  pointer?: string
  /** The other language the place lies in, which is where it is filled. */
  locale?: string
  /** The fields whose values hide the place, by label, where a condition takes it off screen. */
  hiddenBy?: string
}

function placed(groups: readonly GapGroup[], document: GapDocument, schema: GapSchema, lang: string, t: Translate, shown: string | undefined) {
  const all = new Map<string, Omit<PlaceLink, 'label'>>()
  for (const group of groups) {
    const here = group.locale === undefined || group.locale === shown
    for (const pointer of group.paths) {
      const values = group.document ?? (here && group.document === undefined ? document : null)
      const { name, hiddenBy } = walkPlace(pointer, values, schema, lang, t)
      const place = `${name}${hiddenBy && ` ${t('gaps.hiddenBy', { fields: hiddenBy })}`}`
      const label = here ? place : `${place} (${group.locale?.toUpperCase()})`
      if (!all.has(label)) all.set(label, { ...(hiddenBy ? { hiddenBy } : {}), ...(here ? (hiddenBy ? {} : { pointer }) : { locale: group.locale }) })
    }
  }
  return [...all]
}

/** Places for a notice: a line for each of the first three, with what is wrong there where that is known, their names and how many more there are. */
export interface ListedPlaces {
  lines: string[]
  links: PlaceLink[]
  rest: number
}

/** The places a form marks, with the way out where one text covers all of them. */
export interface MarkedPlaces extends ListedPlaces {
  fix?: string
}

/** The places of empty required fields, over all languages; places that read alike are named once and a language is named when it is not `shown`. */
export function gapList(groups: readonly GapGroup[], document: GapDocument, schema: GapSchema, lang: string, t: Translate, shown?: string): ListedPlaces {
  const all = placed(groups, document, schema, lang, t, shown)
  const links = all.slice(0, SHOWN).map(([label, place]) => ({ label, ...place }))
  const unnamed = groups.reduce((sum, group) => sum + Math.max(0, group.total - group.paths.length), 0)
  return { lines: links.map(({ label }) => label), links, rest: all.length - links.length + unnamed }
}

/** The places of `gapList` for a sentence. */
export function gapPlaces(...of: Parameters<typeof gapList>): string {
  const { lines, rest } = gapList(...of)
  const [, , , , t] = of
  const places = lines.join(', ')
  return rest > 0 ? t('gaps.more', { places, n: rest }) : places
}

/** The lines of a notice for `places`, the last one with how many more there are. */
export const placeLines = (t: Translate, { lines, rest }: ListedPlaces): string[] => (rest > 0 ? [...lines, t('gaps.rest', { n: rest })] : lines)

/** `places` as the lines of a notice; those that read alike, cause included, are named once. */
export function listedPlaces(places: readonly { label: string, cause?: string, pointer?: string }[]): ListedPlaces {
  const lines = new Map(places.map((place) => [place.cause === undefined ? place.label : `${place.label}: ${place.cause}`, place]))
  const shown = [...lines].slice(0, SHOWN)
  return {
    lines: shown.map(([line]) => line),
    links: shown.map(([, { label, pointer }]) => ({ label, ...(pointer === undefined ? {} : { pointer }) })),
    rest: lines.size - shown.length,
  }
}

/** `parts` as the places of one notice, with their way out where all of them have the same. */
export function joinedPlaces(parts: readonly MarkedPlaces[]): MarkedPlaces {
  const lines = parts.flatMap((part) => part.lines)
  const [fix] = parts.map((part) => part.fix)
  return {
    lines: lines.slice(0, SHOWN),
    links: parts.flatMap((part) => part.links).slice(0, SHOWN),
    rest: parts.reduce((sum, part) => sum + part.rest, Math.max(0, lines.length - SHOWN)),
    ...(fix !== undefined && parts.every((part) => part.fix === fix) ? { fix } : {}),
  }
}

/** The refused places of the document shown, each with what is wrong there and its name to lead to. */
export function problemPlaces(problems: readonly { pointer: string, cause: string }[], document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate): ListedPlaces {
  return listedPlaces(problems.map(({ pointer, cause }) => ({ pointer, cause, label: placeName(pointer, document, schema, lang, t) })))
}
