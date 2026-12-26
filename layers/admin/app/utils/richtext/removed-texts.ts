import { getSchema } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import type { BlockNode } from '#kestrel-admin/types/api'
import { fieldIs, type SerializedField } from '#kestrel-admin/types/kestrel'
import { asFieldDef } from '../edit-form'
import type { GapSchema } from '../gap-places'
import { asBlocks } from '../revision-normalize'
import { detectRichtextLoss, stillLost, type RichtextLoss } from '../richtext-loss'
import { buildRichtextExtensions } from '../richtext-extensions'
import { resolveRichtextConfig } from '../richtext-options'
import type { RowMemory } from '../row-memory'
import { changedRowPairs, copySource, pairedByWords } from '../row-pairs'
import { BLOCK_SCOPE_PREFIX } from '../editor-form-context'
import { beyond, keepsWords, NO_LOSS, removesAnything } from './gone-content'

/** A stored rich text of which a save of the edited one removes something. */
export interface RemovedText {
  /** The JSON Pointer of the text in the edited document. */
  pointer: string
  /** Names the text apart from every other one for as long as the form is open, wherever its block or row moves. */
  place: string
  /** The id of the block that holds the text, `null` for a field of the entry itself. */
  block: string | null
  /** The key of the text's own field. */
  name: string
  before: string
  after: string
  loss: RichtextLoss
  /** Whether `after` has every word of `before`. */
  keepsWords: boolean
}

/** Two versions of a document, the fields to compare and the definitions of its fields and blocks. */
export interface RemovedTextsInput {
  before: Readonly<Record<string, unknown>>
  after: Readonly<Record<string, unknown>>
  keys: readonly string[]
  blocksField: string
  schema: GapSchema
  /** The keys the form gives the rows of its repeaters. */
  rowMemory?: ReadonlyMap<string, RowMemory>
  blockOrigins?: BlockOrigins
}

/** The id of the block each block added since the form was opened was copied from, null for one that is new. */
export type BlockOrigins = ReadonlyMap<string, string | null>

type Fields = Record<string, SerializedField>
interface PlacedBlock { id: string, at: number, node: BlockNode, value: unknown, pointer: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isField = (value: unknown): value is SerializedField => isRecord(value) && typeof value.type === 'string'
const step = (name: string): string => name.replace(/~/g, '~0').replace(/\//g, '~1')

function subFields(field: SerializedField): Fields {
  const raw = field.options?.fields
  return isRecord(raw) ? Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, SerializedField] => isField(entry[1]))) : {}
}

function placedBlocks(blocks: unknown, pointer: string, found = new Map<string, PlacedBlock>()): Map<string, PlacedBlock> {
  asBlocks(blocks).forEach((node, i) => {
    if (!isRecord(node)) return
    const at = `${pointer}/${i}`
    const id = typeof node.id === 'string' && node.id !== '' && !found.has(node.id) ? node.id : at
    found.set(id, { id, at: found.size, node, value: node.props, pointer: at })
    for (const [slot, children] of Object.entries(node.slots ?? {})) placedBlocks(children, `${at}/slots/${step(slot)}`, found)
  })
  return found
}

function blockPairs(before: ReadonlyMap<string, PlacedBlock>, after: ReadonlyMap<string, PlacedBlock>, origins: BlockOrigins): [PlacedBlock, PlacedBlock][] {
  const kept = [...before.values()].flatMap((block): [PlacedBlock, PlacedBlock][] => {
    const now = after.get(block.id)
    return now ? [[block, now]] : []
  })
  const gone = [...before.values()].filter(({ id }) => !after.has(id))
  const added = gone.length > 0 ? [...after.values()].filter(({ id }) => !before.has(id)) : []
  const copies = pairedByWords(gone, added, (one, other, like) => {
    if (one.node.type !== other.node.type) return null
    const from = copySource(other.id, origins, before)
    if (from !== undefined) return from === one.id ? 1 : null
    return like > 0 ? like : null
  })
  return [...kept.filter(([one, now]) => one.node.type === now.node.type), ...copies]
}

/**
 * Reads the stored rich texts of `before` that `after` replaces with one the editor took something out of, whoever
 * wrote it: a text of the entry, of a block found again by its id, or of a repeater row found again by its key or its
 * words. The copy of a removed block or row stands for it. A block, a row or a field that `after` no longer has at all
 * was removed on purpose and is not among them. The reader keeps what it found out about stored texts, for a form that
 * asks again with every change.
 */
export function removedTextsReader(): (input: RemovedTextsInput) => RemovedText[] {
  const editors = new Map<string, Schema>()
  const stored = new Map<string, RichtextLoss | null>()

  const editorOf = (field: SerializedField): Schema => {
    const key = JSON.stringify([field.options?.headings, field.options?.formats])
    const def = asFieldDef(field)
    const known = editors.get(key) ?? getSchema(buildRichtextExtensions(resolveRichtextConfig(fieldIs(def, 'richtext') ? def.options : undefined)))
    editors.set(key, known)
    return known
  }

  const removedFrom = (field: SerializedField, before: string, after: string): RichtextLoss | null => {
    const key = JSON.stringify([field.options?.headings, field.options?.formats, before])
    const lost = stored.has(key) ? stored.get(key) : detectRichtextLoss(editorOf(field), before)
    stored.set(key, lost ?? null)
    if (!lost || !removesAnything(lost)) return null
    const removed = stillLost(beyond(lost, detectRichtextLoss(editorOf(field), after) ?? NO_LOSS), after)
    return removed && removesAnything(removed) ? removed : null
  }

  return ({ before, after, keys, blocksField, schema, rowMemory, blockOrigins = new Map() }) => {
    const removed: RemovedText[] = []

    const compare = (fields: Fields, old: Readonly<Record<string, unknown>>, now: Readonly<Record<string, unknown>>, names: readonly string[], base: string, block: string | null, place: (name: string) => string): void => {
      for (const name of names) {
        const field = fields[name]
        const from = old[name]
        const to = now[name]
        if (!field || from === to) continue
        const pointer = `${base}/${step(name)}`
        if (field.type === 'richtext' && typeof from === 'string') {
          const text = typeof to === 'string' ? to : ''
          const loss = removedFrom(field, from, text)
          if (loss) removed.push({ pointer, place: place(name), block, name, before: from, after: text, loss, keepsWords: keepsWords(from, text) })
        } else if (field.type === 'repeater' && Array.isArray(from) && Array.isArray(to)) {
          const inside = subFields(field)
          for (const pair of changedRowPairs(from, to, rowMemory?.get(place(name)))) {
            const row: unknown = from[pair.from]
            const next: unknown = to[pair.to]
            if (isRecord(row) && isRecord(next)) compare(inside, row, next, Object.keys(inside), `${pointer}/${pair.to}`, block, (inner) => `${place(name)}#${pair.key ?? `@${pair.to}`}/${inner}`)
          }
        }
      }
    }

    compare(schema.fields, before, after, keys.filter((key) => key !== blocksField), '', null, (name) => `${name}/${name}`)
    if (blocksField !== '' && keys.includes(blocksField) && before[blocksField] !== after[blocksField]) {
      const now = placedBlocks(after[blocksField], `/${step(blocksField)}`)
      const defs = new Map(schema.blocks.map((def) => [def.name, def.fields]))
      for (const [{ node }, { id, node: next, pointer }] of blockPairs(placedBlocks(before[blocksField], `/${step(blocksField)}`), now, blockOrigins)) {
        const fields = defs.get(node.type)
        if (fields) compare(fields, node.props ?? {}, next.props ?? {}, Object.keys(fields), `${pointer}/props`, id, (name) => `${BLOCK_SCOPE_PREFIX}${id}/${name}`)
      }
    }
    return removed
  }
}
