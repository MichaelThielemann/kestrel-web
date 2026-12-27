import type { UndeclaredLoss } from '@michaelthielemann/kestrel-contracts/completeness'
import { pointerTo } from '@michaelthielemann/kestrel-contracts/helpers/corrections'
import {
  schemaWalk,
  type SchemaWalk,
  type UndeclaredPlace,
} from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import { undeclaredLoss } from '@michaelthielemann/kestrel-contracts/helpers/undeclared-loss'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { blockShape } from './block-shape'
import type { FieldTypes } from './field-types'
import type { ValuePath } from './held-references'
import { matchesPattern } from './schema-pattern'

type Places = readonly UndeclaredPlace[]

/** What the values of an entry are held against, as the admin knows it. */
export interface DeclaredModel {
  /** The fields of the entry, each with the schema the server checks it with, if it has one. */
  fields: Readonly<Record<string, Pick<SerializedField, 'schema'>>>
  /** The field that holds the blocks of the site; empty where the entry has none. */
  blocksField: string
  blocks: readonly Pick<SerializedBlock, 'name' | 'fields' | 'slots'>[]
  fieldTypes: FieldTypes
}

interface Known {
  walk: SchemaWalk
  places: WeakMap<object, Places>
}

const known = new WeakMap<object, Known>()

function knownBy(source: object, schemaOf: () => Record<string, unknown>): Known {
  const before = known.get(source)
  if (before !== undefined) return before
  const found = { walk: schemaWalk(schemaOf(), matchesPattern), places: new WeakMap<object, Places>() }
  known.set(source, found)
  return found
}

function remembered(places: WeakMap<object, Places>, value: object, find: () => Places): Places {
  const before = places.get(value)
  if (before !== undefined) return before
  const found = find()
  places.set(value, found)
  return found
}

/**
 * The parts of the value of the field `name` its schema does not declare, empty ones included, as the server finds them
 * when it holds a write against what is stored. A value or a block that was looked into before is not looked into again:
 * it relies on values being replaced on change.
 */
export function undeclaredIn(
  name: string,
  value: unknown,
  { fields, blocksField, blocks, fieldTypes }: DeclaredModel,
): Places {
  if (typeof value !== 'object' || value === null) return []
  const own = fields[name]?.schema
  if (own !== undefined) {
    const { walk, places } = knownBy(own, () => own)
    return remembered(places, value, () => walk.undeclared(value))
  }
  if (name !== blocksField || !Array.isArray(value)) return []
  const { walk, places } = knownBy(blocks, () => blockShape(blocks, fieldTypes))
  return value.flatMap((node: unknown, index): Places => {
    if (typeof node !== 'object' || node === null) return []
    const inside = remembered(places, node, () => walk.undeclared([node]))
    return inside.map((place) => ({ ...place, path: [index, ...place.path.slice(1)] }))
  })
}

const ENTRY = 'entry'

/**
 * What a write of the fields `written` deletes from the fields `stored` of an entry because its schemas do not declare it,
 * counted as the server counts it; `null` when that is nothing.
 */
export function undeclaredLossIn(
  stored: Readonly<Record<string, unknown>>,
  written: Readonly<Record<string, unknown>>,
  model: DeclaredModel,
): UndeclaredLoss | null {
  const targets = [...new Set([...Object.keys(model.fields), model.blocksField])].map((name) => `${ENTRY}.${name}`)
  const undeclared = (target: string, value: unknown) => {
    const places = undeclaredIn(target.slice(ENTRY.length + 1), value, model).map(({ path, kind, name }) => ({
      path: pointerTo(...path),
      kind,
      name,
    }))
    return { places, total: places.length, unhidden: 0 }
  }
  return undeclaredLoss({ targets: () => targets, undeclared }, ENTRY, stored, written)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `value` without the parts at `paths`; everything beside them stays the same, and a `value` that is such a part itself becomes `null`. */
export function withoutParts(value: unknown, paths: readonly ValuePath[]): unknown {
  if (paths.length === 0) return value
  if (paths.some((path) => path.length === 0)) return null
  const goes = (key: string | number) => paths.some((path) => path.length === 1 && path[0] === key)
  const kept = (part: unknown, key: string | number) =>
    withoutParts(
      part,
      paths.filter((path) => path[0] === key).map((path) => path.slice(1)),
    )
  if (Array.isArray(value)) return value.flatMap((entry: unknown, index) => (goes(index) ? [] : [kept(entry, index)]))
  return isRecord(value)
    ? Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !goes(key))
          .map(([key, part]) => [key, kept(part, key)]),
      )
    : value
}
