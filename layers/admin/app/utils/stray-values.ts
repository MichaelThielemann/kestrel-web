import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import type { FieldTypes } from '#kestrel-core/field-types'
import type { ValuePath } from '#kestrel-core/held-references'
import { undeclaredIn, withoutParts } from '#kestrel-core/undeclared'
import { pointerOf } from './hidden-place'
import { isEmptyValue } from './kestrel/empty-value'
import { subFieldsOf } from './sub-fields'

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

const isRecord = (value: unknown): value is Values => typeof value === 'object' && value !== null && !Array.isArray(value)
const holdsNothing = (value: unknown): boolean => isEmptyValue(value) || (typeof value === 'object' && value !== null && Object.values(value).every(holdsNothing))

const partAt = (value: unknown, path: ValuePath): unknown => path.reduce<unknown>((part, step) => (typeof part === 'object' && part !== null ? Reflect.get(part, step) : undefined), value)

type Spot = Pick<StrayValue, 'at' | 'within' | 'kind'> & { holder: ValuePath }

function spotIn(fields: Readonly<Record<string, SerializedField>>, path: ValuePath, from: number, outer: ValuePath): Spot {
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
  const { holder, ...spot } = spotIn(schema.blocks.find(({ name }) => name === type)?.fields ?? {}, path, end + 1, path.slice(0, end))
  return { ...named, block, ...spot, holder: pointerOf(holder) }
}

/**
 * The fields `keys` of a document without what a save cannot send; a value without any of it stays the same one.
 * `blocksField` names the one that holds the blocks, if any. A block whose type is gone is named and stays, unless
 * `dropBlocks` leaves it out as well.
 */
export function withoutStrays(values: Readonly<Values>, keys: readonly string[], blocksField: string, schema: StraySchema, { dropBlocks = false }: { dropBlocks?: boolean } = {}): WithoutStrays {
  const looked = keys.filter((name) => Object.hasOwn(values, name)).map((name) => {
    const found = undeclaredIn(name, values[name], { ...schema, blocksField }).map(({ path }) => ({ path, stray: strayAt(values, [name, ...path], blocksField, schema) }))
    const cut = found.filter(({ stray }) => stray.kind !== 'type' || dropBlocks).map(({ path }) => path)
    return { name, kept: withoutParts(values[name], cut), strays: found.map(({ stray }) => stray) }
  })
  return {
    values: Object.fromEntries(looked.map(({ name, kept }) => [name, kept])),
    strays: looked.flatMap(({ strays }) => strays).filter(({ kind, value }) => kind === 'type' || !holdsNothing(value)),
  }
}

/** Keeps the members in `strays` away from what edits the value around them: `without` hands the value over, `onto` puts them back into the one that comes in its place, unless that is no object. */
export function heldStrays(strays: readonly StrayValue[]): { without: (value: unknown) => unknown, onto: (value: unknown) => unknown } {
  const members = strays.filter(({ within }) => within.length === 1 && typeof within[0] === 'string')
  return {
    without: (value) => withoutParts(value, members.map(({ within }) => within)),
    onto: (value) => (members.length > 0 && isRecord(value) ? { ...value, ...Object.fromEntries(members.map((member) => [member.name, member.value])) } : value),
  }
}
