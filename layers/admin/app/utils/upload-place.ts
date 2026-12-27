import { boundaryCast } from '#kestrel/cast'
import { blockPointers } from './gap-marks'
import { BLOCK_SCOPE_PREFIX } from './editor-form-context'
import { findInTree, updatePropById, type BlockRow } from './block-tree'
import { reconcileKeys } from './repeater-keys'
import type { RowMemory } from './row-memory'

/** The place a media field's upload belongs to, as it is in the form right now. */
export interface UploadPlace {
  /** The form field that holds the value. */
  root: string
  /** Names the write of the value to the undo history. */
  step: string
  value: unknown
  /** The place as a JSON Pointer of the document. */
  pointer: string
  /** The new value of `root` with `next` at the place. */
  replaced: (next: unknown) => unknown
  /** Notes `next` in the remembered rows of the lists around the place, so that they keep their keys. */
  remember: (next: unknown) => void
}

export interface UploadPlaceOptions {
  values: Record<string, unknown>
  blocksField: string
  /** The path of the field: its block or nothing, the rows around it as `list#key`, and its own key. */
  address: string
  memory: Map<string, RowMemory>
  /** The props of a block with the defaults its fields show. */
  propsOf: (block: BlockRow) => Record<string, unknown>
}

type Row = Record<string, unknown>

function rowOf(known: RowMemory, rows: readonly Row[], key: number): number {
  const at = known.keys.indexOf(key)
  if (at < 0) return -1
  const saved = known.rows.map((row) => JSON.stringify(row))
  const now = rows.map((row) => JSON.stringify(row))
  const own = saved[at]
  const sameLength = saved.length === now.length
  if (sameLength && saved.every((row, i) => row === now[i])) return at
  const found = now.flatMap((row, i) => (row === own ? [i] : []))
  return found.length === 1 && saved.filter((row) => row === own).length === 1 ? found[0]! : -1
}

interface Walked {
  value: unknown
  path: string[]
  replaced: (next: unknown) => unknown
  remember: (next: unknown) => void
}

function walk(container: Row, at: string, steps: readonly string[], memory: Map<string, RowMemory>): Walked | null {
  const [step = '', ...rest] = steps
  const [name = '', key] = step.split('#')
  if (key === undefined) {
    return {
      value: container[name],
      path: [name],
      replaced: (next) => ({ ...container, [name]: next }),
      remember: () => {},
    }
  }
  const list = `${at}/${name}`
  const known = memory.get(list)
  const rows = container[name]
  if (!known || !Array.isArray(rows)) return null
  const typed = boundaryCast<Row[]>(rows, 'json')
  const index = rowOf(known, typed, Number(key))
  if (index < 0) return null
  const inner = walk(typed[index]!, `${list}#${key}`, rest, memory)
  if (!inner) return null
  const rowsWith = (next: unknown) =>
    typed.map((row, i) => (i === index ? boundaryCast<Row>(inner.replaced(next), 'json') : row))
  return {
    value: inner.value,
    path: [name, String(index), ...inner.path],
    replaced: (next) => ({ ...container, [name]: rowsWith(next) }),
    remember: (next) => {
      const after = rowsWith(next)
      let seq = known.next
      const keys = reconcileKeys(known.rows, known.keys, typed, () => seq++).keys
      keys[index] = Number(key)
      memory.set(list, { ...known, rows: after, keys, next: seq })
      inner.remember(next)
    },
  }
}

/** Where the upload of the field at `address` goes, `null` once its block or a row around it is gone. */
export function uploadPlace({ values, blocksField, address, memory, propsOf }: UploadPlaceOptions): UploadPlace | null {
  const [at = '', ...steps] = address.split('/')
  const first = steps[0]?.split('#')[0] ?? ''
  if (at.startsWith(BLOCK_SCOPE_PREFIX)) {
    const id = at.slice(BLOCK_SCOPE_PREFIX.length)
    const blocks = boundaryCast<BlockRow[] | undefined>(values[blocksField], 'json') ?? []
    const found = findInTree(blocks, id)
    if (!found) return null
    const walked = walk(propsOf(found.block), at, steps, memory)
    if (!walked) return null
    return {
      root: blocksField,
      step: `content:prop:${id}:${first}`,
      value: walked.value,
      pointer: ['', `${blocksField}${blockPointers(blocks, new Set([id]))[0] ?? ''}`, 'props', ...walked.path].join(
        '/',
      ),
      replaced: (next) => updatePropById(blocks, id, first, boundaryCast<Row>(walked.replaced(next), 'json')[first]),
      remember: walked.remember,
    }
  }
  const walked = walk(values, at, steps, memory)
  if (!walked) return null
  return {
    root: first,
    step: first,
    value: walked.value,
    pointer: ['', ...walked.path].join('/'),
    replaced: (next) => boundaryCast<Row>(walked.replaced(next), 'json')[first],
    remember: walked.remember,
  }
}
