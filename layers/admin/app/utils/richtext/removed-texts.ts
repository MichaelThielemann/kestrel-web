import { getSchema } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import type { BlockNode } from '#kestrel-admin/types/api'
import { fieldIs, type SerializedField } from '#kestrel-admin/types/kestrel'
import { asFieldDef } from '../edit-form'
import type { GapSchema } from '../gap-places'
import { asBlocks } from '../revision-normalize'
import { detectRichtextLoss, stillLost, writtenHtml, type RichtextLoss } from '../richtext-loss'
import { buildRichtextExtensions } from '../richtext-extensions'
import { resolveRichtextConfig } from '../richtext-options'
import type { RowMemory } from '../row-memory'
import { copySource, pairedByWords, rowHeirs } from '../row-pairs'
import { subFieldsOf } from '../sub-fields'
import { BLOCK_SCOPE_PREFIX } from '../editor-form-context'
import { cleaningLoss } from './cleaned-content'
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
type Values = Readonly<Record<string, unknown>>
interface PlacedBlock {
  id: string
  at: number
  node: BlockNode
  value: unknown
  pointer: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const step = (name: string): string => name.replace(/~/g, '~0').replace(/\//g, '~1')

function placedBlocks(
  blocks: unknown,
  pointer: string,
  found = new Map<string, PlacedBlock>(),
): Map<string, PlacedBlock> {
  asBlocks(blocks).forEach((node, i) => {
    if (!isRecord(node)) return
    const at = `${pointer}/${i}`
    const id = typeof node.id === 'string' && node.id !== '' && !found.has(node.id) ? node.id : at
    found.set(id, { id, at: found.size, node, value: node.props, pointer: at })
    for (const [slot, children] of Object.entries(node.slots ?? {}))
      placedBlocks(children, `${at}/slots/${step(slot)}`, found)
  })
  return found
}

interface Heir {
  now: Values
  pointer: string
  block: string | null
  place: string
}

function blockHeirs(
  before: ReadonlyMap<string, PlacedBlock>,
  after: ReadonlyMap<string, PlacedBlock>,
  origins: BlockOrigins,
): [PlacedBlock, PlacedBlock[]][] {
  const added = [...after.values()]
    .filter(({ id }) => !before.has(id))
    .map((block) => ({ block, from: copySource(block.id, origins, before) }))
  const known = [...before.values()].map((one): [PlacedBlock, PlacedBlock[]] => {
    const itself = after.get(one.id)
    return [
      one,
      [...(itself ? [itself] : []), ...added.filter(({ from }) => from === one.id).map(({ block }) => block)].filter(
        ({ node }) => node.type === one.node.type,
      ),
    ]
  })
  const gone = known.flatMap(([one, heirs]) => (heirs.length === 0 && !after.has(one.id) ? [one] : []))
  const unknown = gone.length > 0 ? added.flatMap(({ block, from }) => (from === undefined ? [block] : [])) : []
  const alike = pairedByWords(gone, unknown, (one, other, like) =>
    one.node.type === other.node.type && like > 0 ? like : null,
  )
  return [...known, ...alike.map(([one, other]): [PlacedBlock, PlacedBlock[]] => [one, [other]])]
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
    const known =
      editors.get(key) ??
      getSchema(buildRichtextExtensions(resolveRichtextConfig(fieldIs(def, 'richtext') ? def.options : undefined)))
    editors.set(key, known)
    return known
  }

  const removedFrom = (field: SerializedField, before: string, after: string): RichtextLoss | null => {
    const key = JSON.stringify([field.options?.headings, field.options?.formats, before])
    const lost = stored.has(key) ? stored.get(key) : detectRichtextLoss(editorOf(field), before)
    stored.set(key, lost ?? null)
    if (!lost || !removesAnything(lost)) return null
    const gone = beyond(lost, detectRichtextLoss(editorOf(field), after) ?? NO_LOSS)
    const alignment = gone.alignment && cleaningLoss(writtenHtml(editorOf(field), before))?.alignment !== true
    return stillLost({ ...gone, alignment }, before, after)
  }

  return ({ before, after, keys, blocksField, schema, rowMemory, blockOrigins = new Map() }) => {
    const removed: RemovedText[] = []

    const compare = (fields: Fields, old: Values, heirs: readonly Heir[], names: readonly string[]): void => {
      const [first] = heirs
      if (!first) return
      for (const name of names) {
        const field = fields[name]
        const from = old[name]
        const to = first.now[name]
        if (!field || from === to) continue
        if (field.type === 'richtext' && typeof from === 'string') {
          const text = typeof to === 'string' ? to : ''
          const loss = removedFrom(field, from, text)
          if (loss)
            removed.push({
              pointer: `${first.pointer}/${step(name)}`,
              place: `${first.place}/${name}`,
              block: first.block,
              name,
              before: from,
              after: text,
              loss,
              keepsWords: keepsWords(from, text),
            })
        } else if (field.type === 'repeater' && Array.isArray(from)) compareRows(subFieldsOf(field), from, name, heirs)
      }
    }

    const compareRows = (fields: Fields, rows: readonly unknown[], name: string, holders: readonly Heir[]): void => {
      const lists = holders.flatMap((holder) => {
        const list: unknown = holder.now[name]
        const place = `${holder.place}/${name}`
        return Array.isArray(list) ? [{ holder, place, list, heirs: rowHeirs(rows, list, rowMemory?.get(place)) }] : []
      })
      rows.forEach((row, i) => {
        const heirs = lists.flatMap(({ holder, place, list, heirs }) =>
          (heirs[i] ?? []).map(({ at, key, changed }) => {
            const now: unknown = list[at]
            return {
              changed,
              now,
              pointer: `${holder.pointer}/${step(name)}/${at}`,
              block: holder.block,
              place: `${place}#${key ?? `@${at}`}`,
            }
          }),
        )
        if (!heirs[0]?.changed || !isRecord(row)) return
        compare(
          fields,
          row,
          heirs.flatMap((heir) => (isRecord(heir.now) ? [{ ...heir, now: heir.now }] : [])),
          Object.keys(fields),
        )
      })
    }

    for (const name of keys)
      if (name !== blocksField)
        compare(schema.fields, before, [{ now: after, pointer: '', block: null, place: name }], [name])
    if (blocksField !== '' && keys.includes(blocksField) && before[blocksField] !== after[blocksField]) {
      const root = `/${step(blocksField)}`
      const defs = new Map(schema.blocks.map((def) => [def.name, def.fields]))
      for (const [{ node }, heirs] of blockHeirs(
        placedBlocks(before[blocksField], root),
        placedBlocks(after[blocksField], root),
        blockOrigins,
      )) {
        const fields = defs.get(node.type)
        if (fields)
          compare(
            fields,
            node.props ?? {},
            heirs.map((heir) => ({
              now: heir.node.props ?? {},
              pointer: `${heir.pointer}/props`,
              block: heir.id,
              place: `${BLOCK_SCOPE_PREFIX}${heir.id}`,
            })),
            Object.keys(fields),
          )
      }
    }
    return removed
  }
}
