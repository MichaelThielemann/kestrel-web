import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import type { FieldTypes } from '#kestrel-core/field-types'
import type { ValuePath } from '#kestrel-core/held-references'
import { undeclaredIn, withoutParts } from '#kestrel-core/undeclared'
import { pointerOf, tokensOf } from './hidden-place'
import { isEmptyValue } from './kestrel/empty-value'
import { subFieldsOf } from './sub-fields'
import type { DeletedPlace } from './undeclared-consent'

/** A stored value nothing in the schema stands for any more: the server refuses it, so a save cannot send it. */
export interface StrayValue {
  /** The way from the document to the value. */
  path: ValuePath
  /** `path` as a JSON Pointer. */
  pointer: string
  /** The JSON Pointer of what holds it: its block, its row, or the field whose value it is a part of. */
  holder: string
  /** The id of the block it stands in; `null` in a field of the entry itself. */
  block: string | null
  /** The way to the holder from the props of that block, or from the entry; empty for the block itself. */
  at: ValuePath
  /** The way from the holder to the value, `props` and `slots` left out; empty for a holder that goes as a whole. */
  within: ValuePath
  /** The type of a block that is gone, else the last name on the way to the value. */
  name: string
  /** `type`: a whole block whose type is gone. */
  kind: 'field' | 'slot' | 'type'
  value: unknown
}

/** The definitions the values of a document are held against. */
export interface StraySchema {
  fields: Readonly<Record<string, SerializedField>>
  blocks: readonly Pick<SerializedBlock, 'name' | 'fields' | 'slots'>[]
  /** The field types the website declares itself. */
  fieldTypes: FieldTypes
}

/** The values of a document without those a save cannot send, and what was left out, in the order of the document. */
export interface WithoutStrays {
  values: Record<string, unknown>
  strays: StrayValue[]
}

type Values = Record<string, unknown>

const isRecord = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const holdsNothing = (value: unknown): boolean =>
  isEmptyValue(value) || (typeof value === 'object' && value !== null && Object.values(value).every(holdsNothing))

/** Whether a person would miss `part`; a block counts whatever it holds. */
export const hasContent = ({ kind, value }: Pick<StrayValue, 'kind' | 'value'>): boolean =>
  kind === 'type' || !holdsNothing(value)

/** Whether the value of `part` is known and a person would miss it. */
export const showsContent = (part: Pick<StrayValue, 'kind' | 'value'>): boolean =>
  part.value !== undefined && hasContent(part)

const partAt = (value: unknown, path: ValuePath): unknown =>
  path.reduce<unknown>(
    (part, step) => (typeof part === 'object' && part !== null ? Reflect.get(part, step) : undefined),
    value,
  )

type Spot = Pick<StrayValue, 'at' | 'within' | 'kind'> & { holder: ValuePath }

function spotIn(
  fields: Readonly<Record<string, SerializedField>>,
  path: ValuePath,
  from: number,
  outer: ValuePath,
): Spot {
  const [name, index] = path.slice(from)
  const field = Object.hasOwn(fields, String(name)) ? fields[String(name)] : undefined
  if (field === undefined) return { holder: outer, at: [], within: path.slice(from), kind: 'field' }
  if (field.type === 'repeater' && typeof index === 'number' && path.length > from + 2) {
    const row = path.slice(0, from + 2)
    const inside = spotIn(subFieldsOf(field), path, from + 2, row)
    return { ...inside, at: [String(name), index, ...inside.at] }
  }
  return { holder: path.slice(0, from + 1), at: [String(name)], within: path.slice(from + 1), kind: 'field' }
}

function strayAt(document: Readonly<Values>, path: ValuePath, blocksField: string, schema: StraySchema): StrayValue {
  const value = partAt(document, path)
  const named = { path, pointer: pointerOf(path), name: String(path.at(-1)), value }
  if (path[0] !== blocksField || path.length < 2) {
    const { holder, ...spot } = spotIn(schema.fields, path, 0, [])
    return { ...named, block: null, ...spot, holder: pointerOf(holder) }
  }
  let end = 2
  while (path[end] === 'slots' && path.length >= end + 3) end += 3
  const node = partAt(document, path.slice(0, end))
  const block = isRecord(node) && typeof node.id === 'string' ? node.id : null
  const rest = path.slice(end)
  const itself = { ...named, holder: pointerOf(path.slice(0, end)), block, at: [] }
  if (rest.length === 0) return { ...itself, within: [], name: isRecord(node) ? String(node.type) : '', kind: 'type' }
  if (rest[0] === 'slots') return { ...itself, within: rest.slice(1), kind: 'slot' }
  if (rest[0] !== 'props' || rest.length === 1) return { ...itself, within: rest, kind: 'field' }
  const type = isRecord(node) ? node.type : undefined
  const { holder, ...spot } = spotIn(
    schema.blocks.find(({ name }) => name === type)?.fields ?? {},
    path,
    end + 1,
    path.slice(0, end),
  )
  return { ...named, block, ...spot, holder: pointerOf(holder) }
}

/** The part of `document` the server names by `pointer`; its value is undefined where the document does not hold it. */
export function strayNamed(
  document: Readonly<Values>,
  { path: pointer, kind, name }: DeletedPlace,
  blocksField: string,
  schema: StraySchema,
): StrayValue {
  const path = tokensOf(pointer).map((token) => (/^\d+$/.test(token) ? Number(token) : token))
  const stray = strayAt(document, path, blocksField, schema)
  return { ...stray, ...(name === undefined ? {} : { name }), ...(kind === 'type' ? { kind } : {}) }
}

const foundIn = (
  values: Readonly<Values>,
  name: string,
  blocksField: string,
  schema: StraySchema,
): { path: ValuePath; stray: StrayValue }[] =>
  undeclaredIn(name, values[name], { ...schema, blocksField }).map(({ path }) => ({
    path,
    stray: strayAt(values, [name, ...path], blocksField, schema),
  }))

/**
 * The fields `keys` of a document without what a save cannot send; a value without any of it stays the same one.
 * `blocksField` names the one that holds the blocks, if any. A block whose type is gone is named and stays, unless
 * `dropBlocks` leaves it out as well.
 */
export function withoutStrays(
  values: Readonly<Values>,
  keys: readonly string[],
  blocksField: string,
  schema: StraySchema,
  { dropBlocks = false }: { dropBlocks?: boolean } = {},
): WithoutStrays {
  const looked = keys
    .filter((name) => Object.hasOwn(values, name))
    .map((name) => {
      const found = foundIn(values, name, blocksField, schema)
      const cut = found.filter(({ stray }) => stray.kind !== 'type' || dropBlocks).map(({ path }) => path)
      return { name, kept: withoutParts(values[name], cut), strays: found.map(({ stray }) => stray) }
    })
  return {
    values: Object.fromEntries(looked.map(({ name, kept }) => [name, kept])),
    strays: looked.flatMap(({ strays }) => strays).filter(hasContent),
  }
}

/** All the fields `keys` of a document hold that nothing in the schema stands for, what has no content included. */
export const straysIn = (
  values: Readonly<Values>,
  keys: readonly string[],
  blocksField: string,
  schema: StraySchema,
): StrayValue[] =>
  keys
    .filter((name) => Object.hasOwn(values, name))
    .flatMap((name) => foundIn(values, name, blocksField, schema).map(({ stray }) => stray))

function sameKey({ path, block, at, within, kind, name, value }: StrayValue): string {
  return JSON.stringify([
    block ?? path[0],
    kind,
    name,
    [...at, ...within].filter((step) => typeof step === 'string'),
    value,
  ])
}

/** `parts` without those `held` has as well. A part is the same one wherever its block or its row stands. */
export function straysBeyond(parts: readonly StrayValue[], held: readonly StrayValue[]): StrayValue[] {
  const left = new Map<string, number>()
  for (const key of held.map(sameKey)) left.set(key, (left.get(key) ?? 0) + 1)
  return parts.filter((part) => {
    const key = sameKey(part)
    const count = left.get(key) ?? 0
    left.set(key, count - 1)
    return count <= 0
  })
}

/** Whether `parts` and `others` are the same parts. */
export const sameStrays = (parts: readonly StrayValue[], others: readonly StrayValue[]): boolean =>
  parts.length === others.length && straysBeyond(parts, others).length === 0

/** Keeps the members in `strays` away from what edits the value around them: `without` hands the value over, `onto` puts them back into the one that comes in its place, unless that is no object. */
export function heldStrays(strays: readonly StrayValue[]): {
  without: (value: unknown) => unknown
  onto: (value: unknown) => unknown
} {
  const members = strays.filter(({ within }) => within.length === 1 && typeof within[0] === 'string')
  return {
    without: (value) =>
      withoutParts(
        value,
        members.map(({ within }) => within),
      ),
    onto: (value) =>
      members.length > 0 && isRecord(value)
        ? { ...value, ...Object.fromEntries(members.map((member) => [member.name, member.value])) }
        : value,
  }
}
