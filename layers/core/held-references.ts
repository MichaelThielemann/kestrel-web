import { schemaWalk, type Judge } from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import { boundaryCast } from './app/utils/cast'
import { mediaAcceptPatterns, type MediaAccept } from './app/utils/media-accept'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { isFieldVisible } from './condition'
import { matchesPattern } from './schema-pattern'

/** The target of a reference to a file of the media library. */
export const MEDIA_TARGET = 'media'

const REF_KEYWORD = 'x-kestrel-ref'
const ACCEPT_KEYWORD = 'x-kestrel-accept'

/** The keys and indexes that lead from a document down to a value in it. */
export type ValuePath = readonly (string | number)[]

type Fields = Readonly<Record<string, SerializedField>>
type Values = Readonly<Record<string, unknown>>

/** The declared field types, by name, as far as their references are read. */
export type ReferenceTypes = Readonly<Record<string, { schema: Record<string, unknown> }>>

/** A field its condition takes off screen, with the fields and values its condition reads. */
export interface HiddenField {
  path: ValuePath
  field: SerializedField
  beside: Fields
  values: Values
}

/** The value of a field, with where it stands. */
export interface PlacedValue {
  path: ValuePath
  field: SerializedField
  value: unknown
  /** The outermost field on the way that a condition hides; absent for a field that is shown. */
  hidden?: HiddenField
}

/** The place of a field in a block. */
export interface BlockPlace {
  /** The type of the block. */
  block: string
  /** The keys and indexes that lead from the props of the block down to the field. */
  prop: ValuePath
  blockId?: string
}

/** The id of a file or an entry that a field holds. */
export interface HeldReference {
  /** Where the field stands. */
  path: ValuePath
  field: SerializedField
  /** The index of the file in a media field that holds a list. */
  item?: number
  /** The keys and indexes that lead from the value of a field of a declared type down to the id. */
  within?: ValuePath
  /** `media` for a file, else the collection of the entry. */
  target: string
  id: string
  /** The media type patterns the field accepts; `null` where it accepts every file. */
  accept: readonly string[] | null
  /** The outermost field on the way that a condition hides; absent for a field that is shown. */
  hidden?: HiddenField
}

/** The id of a file or an entry that a field of a block holds. */
export type BlockReference = HeldReference & BlockPlace

/** Whether the server refuses a write that puts `reference` where another id stood while its target does not exist: it does for the one id of a field of the document itself, and keeps every other id as it is. */
export const refusedWhenMissing = ({ path, field }: Pick<HeldReference, 'path' | 'field'>): boolean =>
  path.length === 1 && field.single === true

type Held = Pick<HeldReference, 'item' | 'within' | 'target' | 'id' | 'accept'>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isId = (value: unknown): value is string => typeof value === 'string' && value !== ''
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

function cellsOf(field: SerializedField): Fields {
  const cells = field.options?.fields
  return isRecord(cells)
    ? boundaryCast<Fields>(Object.fromEntries(Object.entries(cells).filter(([, cell]) => isRecord(cell))), 'json')
    : {}
}

function nearest(judge: Judge, keyword: string): unknown {
  return judge.find((node) => Object.hasOwn(node, keyword))?.[keyword]
}

function markedIn(schema: Record<string, unknown>, value: unknown): Held[] {
  const marked = new Map<string, Held>()
  schemaWalk(schema, matchesPattern).mapStrings(value, (id, judges, within) => {
    for (const judge of id === '' ? [] : judges) {
      const target = nearest(judge, REF_KEYWORD)
      if (!isId(target)) continue
      const patterns = nearest(judge, ACCEPT_KEYWORD)
      const accept = Array.isArray(patterns) ? patterns.filter(isId) : null
      marked.set(JSON.stringify([within, target, accept]), { within, target, id, accept })
    }
    return id
  })
  return [...marked.values()]
}

function heldBy(field: SerializedField, value: unknown, types: ReferenceTypes): Held[] {
  if (field.type === 'media' || field.type === 'relation') {
    const target = field.type === 'media' ? MEDIA_TARGET : field.relation?.collection
    if (target === undefined) return []
    const accept =
      field.type === 'media'
        ? mediaAcceptPatterns(boundaryCast<MediaAccept | undefined>(field.options?.accept, 'json'))
        : null
    if ((field.type === 'media' ? field.options?.multiple : field.relation?.many) !== true)
      return isId(value) ? [{ target, id: value, accept }] : []
    return listOf(value).flatMap((id: unknown, item) =>
      isId(id) ? [{ target, id, accept, ...(field.type === 'media' ? { item } : {}) }] : [],
    )
  }
  const schema = Object.hasOwn(types, field.type) ? types[field.type]?.schema : undefined
  return schema === undefined ? [] : markedIn(schema, value)
}

function walk(fields: Fields, values: unknown, scope: Values, at: ValuePath, around?: HiddenField): PlacedValue[] {
  if (!isRecord(values)) return []
  return Object.entries(fields).flatMap(([name, field]) => {
    const path = [...at, name]
    const hidden = around ?? (isFieldVisible(field, scope) ? undefined : { path, field, beside: fields, values: scope })
    const value = values[name]
    if (field.type === 'repeater') {
      const cells = cellsOf(field)
      return listOf(value).flatMap((row, index) =>
        isRecord(row) ? walk(cells, row, row, [...path, index], hidden) : [],
      )
    }
    return [{ path, field, value, ...(hidden === undefined ? {} : { hidden }) }]
  })
}

/** The value of every field of `fields` in `values`, with those in the rows of a repeater at any depth in place of the repeater. `at` is where `values` stands in the document. */
export function fieldValues(fields: Fields, values: unknown, at: ValuePath = []): PlacedValue[] {
  return isRecord(values) ? walk(fields, values, values, at) : []
}

/** The value of every field of the blocks in `nodes`, and of those in their slots at any depth; a block of a type `blocks` does not have is left out. */
export function blockFieldValues(
  blocks: ReadonlyMap<string, SerializedBlock>,
  nodes: unknown,
  at: ValuePath = [],
): (PlacedValue & BlockPlace)[] {
  return listOf(nodes).flatMap((node, index) => {
    if (!isRecord(node) || typeof node.type !== 'string') return []
    const here = [...at, index]
    const block = node.type
    const fields = blocks.get(block)?.fields ?? {}
    const props = isRecord(node.props) ? node.props : {}
    const defaults = Object.fromEntries(
      Object.entries(fields).flatMap(([name, field]) =>
        field.default === undefined || props[name] !== undefined ? [] : [[name, field.default]],
      ),
    )
    const own = walk(fields, props, { ...props, ...defaults }, [...here, 'props'])
    const slots = isRecord(node.slots) ? Object.entries(node.slots) : []
    return [
      ...own.map((placed) => ({
        ...placed,
        block,
        prop: placed.path.slice(here.length + 1),
        ...(isId(node.id) ? { blockId: node.id } : {}),
      })),
      ...slots.flatMap(([slot, children]) => blockFieldValues(blocks, children, [...here, 'slots', slot])),
    ]
  })
}

/**
 * The files and entries that `fields` hold in `values`, and those in the rows of their repeaters at any depth: of every
 * media and relation field, and at the positions the schema of a declared field type marks with `x-kestrel-ref`, found
 * as the server finds them when it saves the value. A list in a field that takes one id holds none, nor does one id in
 * a field that takes a list. `at` is where `values` stands in the document.
 */
export function heldReferences(
  fields: Fields,
  values: unknown,
  types: ReferenceTypes,
  at: ValuePath = [],
): HeldReference[] {
  return fieldValues(fields, values, at).flatMap(({ value, ...placed }) =>
    heldBy(placed.field, value, types).map((held) => ({ ...placed, ...held })),
  )
}

const keyOf = (path: ValuePath): string => JSON.stringify(path.map(String))

const partAt = (values: unknown, path: ValuePath): unknown =>
  path.reduce<unknown>(
    (part, step) => (Array.isArray(part) ? listOf(part)[Number(step)] : isRecord(part) ? part[step] : undefined),
    values,
  )

function cutsOf(values: Values, { path, within = [], id }: HeldReference): ValuePath[] {
  if (within.length > 0) return [[...path, ...within]]
  const held = partAt(values, path)
  return Array.isArray(held) ? held.flatMap((entry, index) => (entry === id ? [[...path, index]] : [])) : [path]
}

/**
 * `values` without the ids of `references`: an id leaves its list, the one id of a field becomes `null`, and everything
 * beside them stays. `undefined` where an id is a member of an object in a value of a declared type, which has no meaning
 * without it.
 */
export function withoutReferences(
  values: Values,
  references: readonly HeldReference[],
): Record<string, unknown> | undefined {
  const cuts = references.map((reference) => cutsOf(values, reference))
  if (
    references.some(
      ({ within = [] }, at) =>
        within.length > 0 && cuts[at]?.some((path) => !Array.isArray(partAt(values, path.slice(0, -1)))),
    )
  )
    return undefined
  const cut = new Set(cuts.flat().map(keyOf))
  const kept = (value: unknown, at: ValuePath): unknown => {
    if (Array.isArray(value))
      return value.flatMap((entry: unknown, index) =>
        cut.has(keyOf([...at, index])) ? [] : [kept(entry, [...at, index])],
      )
    return isRecord(value) ? membersOf(value, at) : value
  }
  const membersOf = (value: Values, at: ValuePath) =>
    Object.fromEntries(
      Object.entries(value).map(([name, member]) => [
        name,
        cut.has(keyOf([...at, name])) ? null : kept(member, [...at, name]),
      ]),
    )
  return membersOf(values, [])
}

/** The files and entries that the blocks in `nodes` hold, and those in their slots at any depth; a block of a type `blocks` does not have is left out. */
export function blockReferences(
  blocks: ReadonlyMap<string, SerializedBlock>,
  nodes: unknown,
  types: ReferenceTypes,
  at: ValuePath = [],
): BlockReference[] {
  return blockFieldValues(blocks, nodes, at).flatMap(({ value, ...placed }) =>
    heldBy(placed.field, value, types).map((held) => ({ ...placed, ...held })),
  )
}
