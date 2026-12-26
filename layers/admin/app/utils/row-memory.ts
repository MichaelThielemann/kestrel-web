import type { InjectionKey, Ref } from 'vue'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { reconcileKeys } from './repeater-keys'
import { boundaryCast } from '#kestrel/cast'

/** How a repeater looked when it left the screen: its rows with their keys and the keys of the open ones. */
export interface RowMemory {
  rows: Record<string, unknown>[]
  keys: number[]
  /** The key the next new row gets; a key is never given twice. */
  next: number
  open: number[]
  /** The keys that values from outside, such as an undo or a restored draft, left at rows not known for sure to be the ones the keys were given to. */
  guessed?: number[]
  /** Those of them that are new with such a value. */
  brought?: number[]
  /** The key of the row each duplicated one was copied from. */
  copies?: ReadonlyMap<number, number>
  /** The rows and their keys as the record was last read or saved, which a comparison with the stored rows starts from. */
  stored?: Pick<RowMemory, 'rows' | 'keys'>
}

/** Notes that the rows of every repeater are what is stored now, under the keys they have. */
export function rowsAreStored(memory: ReadonlyMap<string, RowMemory>): void {
  for (const entry of memory.values()) {
    entry.stored = { rows: entry.rows, keys: entry.keys }
    entry.guessed = []
    entry.brought = []
  }
}

/** Gives the lists in a copied block or row the memory of those they were copied from; `from` and `to` are the paths of the two. */
export function copyRowMemory(memory: Map<string, RowMemory>, from: string, to: string): void {
  for (const [path, entry] of [...memory]) if (path.startsWith(`${from}/`)) memory.set(`${to}${path.slice(from.length)}`, { ...entry, copies: new Map(entry.copies) })
}

/** Gives the lists the rows and keys they had in `before`, for an undo or redo that brings their values back. */
export function restoreRowMemory(memory: Map<string, RowMemory>, before: ReadonlyMap<string, RowMemory>): void {
  for (const [path, entry] of before) {
    const now = memory.get(path)
    if (!now) continue
    const { stored, copies, open } = now
    memory.set(path, { ...entry, ...(stored === entry.stored ? {} : { guessed: [], brought: [] }), stored, copies, open, next: Math.max(now.next, entry.next) })
  }
}

/** The memory of the repeaters of one form, by the path of the repeater; the editor provides it for as long as it shows a record. */
export const rowMemoryKey = Symbol('kestrel.rowMemory') as InjectionKey<Map<string, RowMemory>>

/** The path of the repeater row around a field. */
export const rowPathKey = Symbol('kestrel.rowPath') as InjectionKey<string>

/** Counts the replacements from outside of the lists around a field, its own repeater's included. */
export const rowsReplacedKey = Symbol('kestrel.rowsReplaced') as InjectionKey<Readonly<Ref<string>>>

/**
 * Whether the field that `steps` lead to still exists below `defs` and `values` and its conditions show it. A step
 * before the last one is `list#key`, the row of a repeater; `at` is the path the steps start from.
 */
export function fieldShownAt(
  defs: Record<string, SerializedField>,
  values: Record<string, unknown>,
  steps: readonly string[],
  at: string,
  memory: ReadonlyMap<string, RowMemory>,
): boolean {
  const [step = '', ...rest] = steps
  const [name = '', key] = step.split('#')
  const field = defs[name]
  if (!field || !isFieldVisible(field, values)) return false
  if (key === undefined) return true
  const list = `${at}/${name}`
  const known = memory.get(list)
  const rows = values[name]
  if (field.type !== 'repeater' || !known || !Array.isArray(rows)) return false
  const row = reconcileKeys(known.rows, known.keys, rows, () => -1).keys.indexOf(Number(key))
  return row >= 0 && fieldShownAt(boundaryCast<Record<string, SerializedField>>(field.options?.fields ?? {}, 'json'), boundaryCast<Record<string, unknown>>(rows[row], 'json'), rest, `${list}#${key}`, memory)
}

/** The JSON Pointer of the place that `steps` lead to, with each `list#key` step read as the row's index now; `null` once a row is gone. */
export function pointerOfSteps(values: Record<string, unknown>, steps: readonly string[], at: string, memory: ReadonlyMap<string, RowMemory>): string | null {
  const [step = '', ...rest] = steps
  const [name = '', key] = step.split('#')
  if (key === undefined) return `/${name}`
  const list = `${at}/${name}`
  const known = memory.get(list)
  const rows = values[name]
  if (!known || !Array.isArray(rows)) return null
  const index = reconcileKeys(known.rows, known.keys, rows, () => -1).keys.indexOf(Number(key))
  const below = index < 0 ? null : pointerOfSteps(boundaryCast<Record<string, unknown>>(rows[index], 'json'), rest, `${list}#${key}`, memory)
  return below === null ? null : `/${name}/${index}${below}`
}
