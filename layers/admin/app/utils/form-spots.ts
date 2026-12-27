import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { BlockRow } from './block-tree'
import type { DocumentForm } from './document-references'
import { blocksOf } from './edit-form'

/** A field with its value: of the document, of a block or of a row at any depth, on screen or hidden by its condition. */
export interface FormSpot {
  field: SerializedField
  value: unknown
  /** The JSON Pointer of the field in the document. */
  pointer: string
  /** The field of the document a write carries the value with. */
  carrier: string
  blockId?: string
  /** The way from the document or the block: a field, then the position of a row and a field of it, and so on. */
  way: readonly string[]
}

type Holder = Record<string, unknown>
type Fields = Record<string, SerializedField>

const isHolder = (value: unknown): value is Holder =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const token = (name: string) => `/${name.replaceAll('~', '~0').replaceAll('/', '~1')}`

function* inHolder(fields: Fields, holder: Holder, at: Omit<FormSpot, 'field' | 'value'>): Generator<FormSpot> {
  for (const [name, field] of Object.entries(fields)) {
    const spot = { ...at, carrier: at.carrier || name, pointer: `${at.pointer}${token(name)}`, way: [...at.way, name] }
    const value = holder[name]
    yield { ...spot, field, value }
    if (field.type !== 'repeater' || !Array.isArray(value)) continue
    const members = boundaryCast<Fields>(field.options?.fields ?? {}, 'json')
    for (const [index, row] of value.entries()) {
      if (isHolder(row))
        yield* inHolder(members, row, {
          ...spot,
          pointer: `${spot.pointer}/${index}`,
          way: [...spot.way, String(index)],
        })
    }
  }
}

function* inBlocks(
  list: readonly BlockRow[],
  defs: ReadonlyMap<string, Fields>,
  at: string,
  carrier: string,
): Generator<FormSpot> {
  for (const [index, block] of list.entries()) {
    const here = `${at}/${index}`
    const fields = defs.get(block.type) ?? {}
    yield* inHolder(fields, block.props ?? {}, { carrier, blockId: block.id, pointer: `${here}/props`, way: [] })
    for (const [slot, held] of Object.entries(block.slots ?? {})) {
      if (Array.isArray(held))
        yield* inBlocks(boundaryCast<BlockRow[]>(held, 'json'), defs, `${here}/slots${token(slot)}`, carrier)
    }
  }
}

/** Every field the document `form` holds, one its condition hides included: its own fields and their rows first, then those of its blocks. */
export function* formSpots({ fields, values, blocksField, blocks }: DocumentForm): Generator<FormSpot> {
  const own = Object.fromEntries(Object.entries(fields).filter(([name]) => name !== blocksField))
  yield* inHolder(own, values, { carrier: '', pointer: '', way: [] })
  if (blocksField)
    yield* inBlocks(
      blocksOf(values, blocksField),
      new Map(blocks.map((def) => [def.name, def.fields])),
      `/${blocksField}`,
      blocksField,
    )
}
