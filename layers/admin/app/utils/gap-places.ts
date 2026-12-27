import { boundaryCast } from '#kestrel/cast'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { LayoutNode, SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { BLOCKS_FIELD } from './block-fields'
import { blockTypeLabel } from './block-tree'
import { choiceRefusal } from './choice-refusal'
import { hidingFields, labelOf, pastHidden, tokensOf } from './hidden-place'
import type { Translate } from '../actions/types'
import { resolveLocalized } from './localized'
import { slotLabel } from './slot-label'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import type { HiddenField } from '#kestrel-core/held-references'
import { layoutFieldNames } from '#kestrel-core/field-layout'

/** How many places a notice names before it counts the rest; a single one more is named too. */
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

/** The definitions the labels of a place and the order of several come from. */
export interface GapSchema {
  fields: Record<string, SerializedField>
  blocks: readonly SerializedBlock[]
  /** The fields as the form shows them from top to bottom, for the order of `fields`; those it leaves out follow, and blocks come last. */
  order?: readonly string[]
}

/** The fields of a form from top to bottom: as `layout` arranges them, then those it leaves out, with `seoFields` at the end. */
export function formOrder(
  fields: Record<string, unknown>,
  layout: readonly LayoutNode[] | undefined,
  seoFields: readonly string[] = [],
): string[] {
  return [
    ...new Set([
      ...layoutFieldNames(layout ?? []),
      ...Object.keys(fields).filter((name) => !seoFields.includes(name)),
      ...seoFields,
    ]),
  ]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The groups of the `gaps` of an answer; entries of another shape are left out. */
export function gapGroups(value: unknown): GapGroup[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry: unknown) => {
    if (!isRecord(entry) || !Array.isArray(entry.paths) || typeof entry.total !== 'number') return []
    const paths = entry.paths.filter((path): path is string => typeof path === 'string')
    return [{ paths, total: entry.total, ...(typeof entry.locale === 'string' ? { locale: entry.locale } : {}) }]
  })
}

const nodeOf = (value: unknown): BlockNode | undefined =>
  isRecord(value) && typeof value.type === 'string' ? boundaryCast<BlockNode>(value, 'json') : undefined

function sharedLabel(blocks: readonly SerializedBlock[], name: string, lang: string): string | null {
  const labels = new Set(
    blocks.flatMap((def) => (def.fields[name] ? [resolveLocalized(def.fields[name].label, lang)] : [])),
  )
  const [label] = labels
  return labels.size === 1 ? (label ?? null) : null
}

function hiddenAt(
  path: readonly string[],
  fields: Record<string, SerializedField>,
  holder: unknown,
  inProps: boolean,
): HiddenField | undefined {
  const field = fields[path.at(-1) ?? '']
  if (!isRecord(holder) || !field?.condition) return undefined
  const defaults = inProps
    ? Object.fromEntries(
        Object.entries(fields).flatMap(([key, other]) => (other.default === undefined ? [] : [[key, other.default]])),
      )
    : {}
  const values = { ...defaults, ...holder }
  return isFieldVisible(field, values) ? undefined : { path, field, beside: fields, values }
}

type Step = number | string

interface PlaceEnd {
  field: SerializedField | undefined
  value: unknown
}

const PATH = ' › '

const layoutOf = (options: unknown): readonly LayoutNode[] | undefined => {
  const layout = isRecord(options) ? options.fieldLayout : undefined
  return Array.isArray(layout) ? boundaryCast<LayoutNode[]>(layout, 'json') : undefined
}

function walkPlace(
  pointer: string,
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
): { name: string; hidden: HiddenField | undefined; position: Step[]; parts: string[]; end?: PlaceEnd } {
  let hidden: HiddenField | undefined
  let end: PlaceEnd | undefined
  let names = schema.order ?? Object.keys(schema.fields)
  const position: Step[] = []
  let inProps = false
  const tokens = tokensOf(pointer)
  const first = Number(tokens[0] || NaN)
  const defs = Object.fromEntries(schema.blocks.map((def) => [def.name, def]))
  const unnamed = (position: number) => t('editor.conflictBlockLabel', { block: t('gaps.block'), position })
  const parts = Number.isInteger(first) ? [t('gaps.row', { n: first + 1 })] : []
  if (parts.length) position.push(first)
  let fields: Record<string, SerializedField> = parts.length ? {} : schema.fields
  let value: unknown = document
  let i = parts.length
  while (i < tokens.length) {
    const name = tokens[i] ?? ''
    const field: SerializedField | undefined = fields[name]
    const label = labelOf(field, name, lang)
    hidden ??= hiddenAt(tokens.slice(0, i + 1), fields, value, inProps)
    value = isRecord(value) ? value[name] : undefined
    const holdsBlocks = field?.type === 'blocks' || (name === BLOCKS_FIELD && fields === schema.fields)
    if (holdsBlocks) position.push(Infinity)
    else position.push(...(names.includes(name) ? [names.indexOf(name)] : [names.length, name]))
    const index = Number(tokens[i + 1])
    if (tokens[i + 1] === undefined || !Number.isInteger(index)) {
      parts.push(label)
      end = { field, value }
      break
    }
    const row: unknown = Array.isArray(value) ? value[index] : undefined
    position.push(index)
    i += 2
    if (!holdsBlocks) {
      parts.push(label, t('gaps.row', { n: index + 1 }))
      fields = boundaryCast<Record<string, SerializedField>>(field?.options?.fields ?? {}, 'json')
      names = formOrder(fields, layoutOf(field?.options))
      value = row
      inProps = false
      continue
    }
    let node = nodeOf(row)
    const named = (entry: BlockNode | undefined, position: number) =>
      entry
        ? t('editor.conflictBlockLabel', {
            block: blockTypeLabel({ id: entry.id ?? '', type: entry.type, props: {} }, defs[entry.type], lang),
            position,
          })
        : unnamed(position)
    parts.push(named(node, index + 1))
    while (tokens[i] === 'slots') {
      const slot = tokens[i + 1] ?? ''
      const at = Number(tokens[i + 2])
      const def = node ? defs[node.type] : undefined
      const held: unknown = node?.slots?.[slot]
      const slotName = (def?.slots?.length ?? 0) > 1 ? slotLabel(def, slot, lang) : null
      if (slotName !== null) parts.push(slotName)
      position.push(Math.max(0, def?.slots?.indexOf(slot) ?? 0), at)
      node = nodeOf(Array.isArray(held) ? held[at] : undefined)
      parts.push(named(node, at + 1))
      i += 3
    }
    if (tokens[i] === 'props') {
      position.push(-1)
      i += 1
    }
    if (!node && schema.blocks.length > 0) {
      const shared = sharedLabel(schema.blocks, tokens[i] ?? '', lang)
      if (shared !== null) parts.push(shared)
      break
    }
    const def = defs[node?.type ?? '']
    fields = def?.fields ?? {}
    names = formOrder(fields, def?.fieldLayout)
    value = node?.props ?? {}
    inProps = true
  }
  return { name: parts.join(PATH), hidden, position, parts, ...(end === undefined ? {} : { end }) }
}

function byPosition(a: { position: readonly Step[] }, b: { position: readonly Step[] }): number {
  for (const [at, part] of a.position.entries()) {
    const other = b.position[at]
    if (other === undefined) return 1
    if (other !== part) return part < other ? -1 : 1
  }
  return a.position.length - b.position.length
}

function walked<P>(
  places: readonly P[],
  pointerOf: (place: P) => string,
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
) {
  return places.map((place) => ({ place, ...walkPlace(pointerOf(place), document, schema, lang, t) })).sort(byPosition)
}

/** `places` as the form shows them from top to bottom, each by the JSON Pointer `pointerOf` gives for it in `document`. */
export const inFormOrder = <P>(...of: Parameters<typeof walked<P>>): P[] => walked(...of).map(({ place }) => place)

/**
 * The name of the place `pointer` points at in `document`, from the labels of the blocks, rows and fields on the way; one
 * that starts with a position names a row and not its list. A field `schema` does not hold reads as its name in words.
 */
export function placeName(
  pointer: string,
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
): string {
  return walkPlace(pointer, document, schema, lang, t).name
}

/** What `document` holds at `pointer`; undefined for a whole block or row, and where nothing is known. */
export const placeValue = (...of: Parameters<typeof placeName>): unknown => walkPlace(...of).end?.value

/**
 * One name for `pointers`, places outside the blocks that differ only in the rows on the way: the name `placeName` gives,
 * with how many rows there are where they are not the same.
 */
export function rowsName(
  pointers: readonly [string, ...string[]],
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
): string {
  const all = pointers.map(tokensOf)
  return walkPlace(pointers[0], document, schema, lang, t)
    .parts.map((part, at) => {
      const rows = new Set(all.map((tokens) => tokens.slice(0, at + 1).join('/'))).size
      return Number.isInteger(Number(all[0]?.[at])) && rows > 1 ? t('gaps.rows', { n: rows }) : part
    })
    .join(PATH)
}

/** A place a notice names and, in an editor, leads to. */
export interface PlaceLink {
  label: string
  /** Where `label` begins in the text; absent where its first appearance after the place before is meant. */
  at?: number
  /** The JSON Pointer of the place in the document shown, or the key of a row; absent where the place cannot be gone to. */
  pointer?: string
  /** The JSON Pointer of the place itself where `pointer` leads to another, which brings it on screen. */
  place?: string
  /** The other language the place lies in, which is where it is filled. */
  locale?: string
  /** The fields whose values hide the place, by label, where a condition takes it off screen. */
  hiddenBy?: string
}

function placed(
  groups: readonly GapGroup[],
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
  shown: string | undefined,
) {
  const all = new Map<string, Omit<PlaceLink, 'label'>>()
  for (const group of groups) {
    const here = group.locale === undefined || group.locale === shown
    const values = group.document ?? (here && group.document === undefined ? document : null)
    for (const { place: pointer, name, hidden } of walked(group.paths, (path) => path, values, schema, lang, t)) {
      const hiddenBy = hidden && hidingFields(hidden, lang).join(', ')
      const place = hiddenBy ? `${name} ${t('gaps.hiddenBy', { fields: hiddenBy })}` : name
      const label = here ? place : `${place} (${group.locale?.toUpperCase()})`
      if (!all.has(label))
        all.set(label, {
          ...(hiddenBy ? { hiddenBy } : {}),
          ...(here ? (hiddenBy ? {} : { pointer }) : { locale: group.locale }),
        })
    }
  }
  return [...all]
}

/** Places for a notice: a line for each of the first three, or of all four, with what is wrong there where that is known, their names and how many more there are. */
export interface ListedPlaces {
  lines: string[]
  links: PlaceLink[]
  rest: number
}

/** How many of `all` places a notice names: the first three, or all four; with `unnamed` ones among the rest never four. */
export const listedOf = (all: number, unnamed = 0): number => (all === SHOWN + 1 && unnamed === 0 ? all : SHOWN)

/** The places of empty required fields, over all languages, each language in the order of the form; places that read alike are named once and a language is named when it is not `shown`. */
export function gapList(
  groups: readonly GapGroup[],
  document: GapDocument,
  schema: GapSchema,
  lang: string,
  t: Translate,
  shown?: string,
): ListedPlaces {
  const all = placed(groups, document, schema, lang, t, shown)
  const unnamed = groups.reduce((sum, group) => sum + Math.max(0, group.total - group.paths.length), 0)
  const links = all.slice(0, listedOf(all.length, unnamed)).map(([label, place]) => ({ label, ...place }))
  return { lines: links.map(({ label }) => label), links, rest: all.length - links.length + unnamed }
}

/** The places of `gapList` for a sentence. */
export function gapPlaces(...of: Parameters<typeof gapList>): string {
  const { lines, rest } = gapList(...of)
  const places = lines.join(', ')
  return rest > 0 ? of[4]('gaps.more', { places, n: rest }) : places
}

/** How many places `listed` stands for, those it only counts included. */
export const countOf = ({ lines, rest }: ListedPlaces): number => lines.length + rest

/** The lines of a notice for `places`, the last one with how many more there are. */
export const placeLines = (t: Translate, { lines, rest }: ListedPlaces): string[] =>
  rest > 0 ? [...lines, t('gaps.rest', { n: rest })] : lines

/** A refused place by its name, with what is wrong there and where a link to it leads. */
export interface MarkedPlace {
  label: string
  cause?: string
  pointer?: string
  /** The JSON Pointer of the place itself where `pointer` leads to another. */
  place?: string
  /** The labels of the fields whose values hide the place. */
  hiddenBy?: readonly string[]
  /** The other language the place lies in, which is where it is corrected. */
  locale?: string
}

/** `places` as the lines of a notice; those that read alike, cause included, are named once. `unnamed` counts more places that are not known by name. */
export function listedPlaces(places: readonly MarkedPlace[], unnamed = 0): ListedPlaces {
  const lines = new Map<string, MarkedPlace>()
  for (const place of places) {
    const line = place.cause === undefined ? place.label : `${place.label}: ${place.cause}`
    if (!lines.has(line)) lines.set(line, place)
  }
  const shown = [...lines].slice(0, listedOf(lines.size, unnamed))
  return {
    lines: shown.map(([line]) => line),
    links: shown.map(([, { label, pointer, place, locale }]) => ({
      label,
      ...(pointer === undefined ? {} : { pointer }),
      ...(place === undefined ? {} : { place }),
      ...(locale === undefined ? {} : { locale }),
    })),
    rest: lines.size - shown.length + unnamed,
  }
}

/** A mark of a form: the place its JSON Pointer names and what is wrong there. */
export interface FormMark {
  pointer: string
  cause: string
  /** The name of the place where the form has another than the labels on the way to it. */
  label?: string
}

/** The places of `marks` in the document shown, in the order of the form; one a condition hides names the fields that hide it and leads where `pastHidden` says. */
export function markedPlaces(
  marks: readonly FormMark[],
  document: Record<string, unknown>,
  schema: GapSchema,
  lang: string,
  t: Translate,
): MarkedPlace[] {
  return walked(marks, (mark) => mark.pointer, document, schema, lang, t).map(
    ({ place: { pointer, cause: said, label: own }, name, hidden, end }) => {
      const label = own ?? name
      const cause = choiceRefusal(t, lang, end?.field, end?.value, said)
      if (hidden === undefined) return { label, pointer, cause }
      const hiddenBy = hidingFields(hidden, lang)
      return {
        label: `${label} ${t('gaps.hiddenBy', { fields: hiddenBy.join(', ') })}`,
        pointer: pastHidden(hidden),
        place: pointer,
        cause,
        hiddenBy,
      }
    },
  )
}
