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
  stored?: Pick<RowMemory, 'rows' | 'keys' | 'guessed'>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const sameRows = (one: readonly unknown[], other: readonly unknown[]): boolean =>
  JSON.stringify(one) === JSON.stringify(other)
const rowsIn = (value: unknown): Record<string, unknown>[] | undefined =>
  Array.isArray(value) ? value.map((row) => (isRecord(row) ? row : {})) : undefined

/**
 * Notes for every repeater the rows that are stored now and their keys, after the record was read or saved. `holderOf`
 * answers the stored values a list outside of a repeater stands in, by the first part of its path. `sent` is the memory
 * as it was when the save that ended now was sent. Stored rows equal to those of the form, of `sent` or of the storage
 * before have the keys of those; any other list is found by comparing its rows with them, which leaves some keys
 * guessed. A list that is not stored keeps what was noted.
 */
export function rowsAreStored(
  memory: Map<string, RowMemory>,
  holderOf: (scope: string) => Record<string, unknown> | undefined,
  sent?: ReadonlyMap<string, RowMemory>,
): void {
  const storedRows = (path: string): Record<string, unknown>[] | undefined => {
    const [, holder = '', name = ''] = /^(.*)\/([^/]*)$/.exec(path) ?? []
    const [, list, key] = /^(.*)#(-?\d+)$/.exec(holder) ?? []
    const around = list === undefined ? undefined : memory.get(list)?.stored
    const values = list === undefined ? holderOf(holder) : around?.rows[around.keys.indexOf(Number(key))]
    return rowsIn(values?.[name])
  }
  for (const [path, entry] of [...memory].sort(([one], [other]) => one.length - other.length)) {
    const rows = storedRows(path)
    if (rows === undefined) continue
    const before = sent?.get(path)
    const own = [entry, before].find((known) => known !== undefined && sameRows(known.rows, rows))
    if (own) {
      const left = (keys: readonly number[] = [], settled: readonly number[] = []): number[] =>
        keys.filter((key) => !settled.includes(key))
      memory.set(path, {
        ...entry,
        stored: { rows, keys: own.keys },
        guessed: left(entry.guessed, own.guessed),
        brought: left(entry.brought, own.brought),
      })
      continue
    }
    const known = before ?? entry.stored
    if (known === entry.stored && known && sameRows(known.rows, rows)) continue
    const { keys, changed } = reconcileKeys(
      known?.rows ?? [],
      known?.keys ?? [],
      rows,
      (
        (next) => () =>
          next--
      )(-1),
    )
    memory.set(path, { ...entry, stored: { rows, keys, guessed: changed } })
  }
}

/** Gives the lists in a copied block or row the memory of those they were copied from; `from` and `to` are the paths of the two. */
export function copyRowMemory(memory: Map<string, RowMemory>, from: string, to: string): void {
  for (const [path, entry] of [...memory])
    if (path.startsWith(`${from}/`))
      memory.set(`${to}${path.slice(from.length)}`, { ...entry, copies: new Map(entry.copies) })
}

/**
 * Lets the rows of `after` keep the keys of those of `before` at the same places, in the lists inside them too, when the
 * form changes the values of rows itself. Lists that hold other rows than `before` are left alone.
 */
export function rowsStayed(
  memory: Map<string, RowMemory>,
  scope: string,
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): void {
  for (const [name, rows] of Object.entries(after)) {
    const path = `${scope}/${name}`
    const entry = memory.get(path)
    const old = rowsIn(before[name])
    const now = rowsIn(rows)
    if (!entry || !old || now?.length !== old.length || !sameRows(entry.rows, old)) continue
    memory.set(path, { ...entry, rows: now })
    now.forEach((row, at) => {
      rowsStayed(memory, `${path}#${entry.keys[at]}`, old[at] ?? {}, row)
    })
  }
}

/** Gives the lists the rows and keys they had in `before`, for an undo or redo that brings their values back. */
export function restoreRowMemory(memory: Map<string, RowMemory>, before: ReadonlyMap<string, RowMemory>): void {
  for (const [path, entry] of before) {
    const now = memory.get(path)
    if (!now) continue
    const { stored, copies, open } = now
    memory.set(path, {
      ...entry,
      ...(stored === entry.stored ? {} : { guessed: [], brought: [] }),
      stored,
      copies,
      open,
      next: Math.max(now.next, entry.next),
    })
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
  return (
    row >= 0 &&
    fieldShownAt(
      boundaryCast<Record<string, SerializedField>>(field.options?.fields ?? {}, 'json'),
      boundaryCast<Record<string, unknown>>(rows[row], 'json'),
      rest,
      `${list}#${key}`,
      memory,
    )
  )
}

/** The JSON Pointer of the place that `steps` lead to, with each `list#key` step read as the row's index now; `null` once a row is gone. */
export function pointerOfSteps(
  values: Record<string, unknown>,
  steps: readonly string[],
  at: string,
  memory: ReadonlyMap<string, RowMemory>,
): string | null {
  const [step = '', ...rest] = steps
  const [name = '', key] = step.split('#')
  if (key === undefined) return `/${name}`
  const list = `${at}/${name}`
  const known = memory.get(list)
  const rows = values[name]
  if (!known || !Array.isArray(rows)) return null
  const index = reconcileKeys(known.rows, known.keys, rows, () => -1).keys.indexOf(Number(key))
  const below =
    index < 0
      ? null
      : pointerOfSteps(boundaryCast<Record<string, unknown>>(rows[index], 'json'), rest, `${list}#${key}`, memory)
  return below === null ? null : `/${name}/${index}${below}`
}

/**
 * The steps to the place that `way` leads to, whose row indexes are read as the `list#key` steps of `pointerOfSteps`. The
 * rows of a list that was not on screen yet have the keys they get there, which are their indexes.
 */
export function stepsOfWay(
  values: Record<string, unknown>,
  way: readonly string[],
  at: string,
  memory: ReadonlyMap<string, RowMemory>,
): string[] {
  const [name = '', index, ...rest] = way
  if (index === undefined) return [name]
  const list = `${at}/${name}`
  const known = memory.get(list)
  const rows: unknown[] = Array.isArray(values[name]) ? values[name] : []
  const row = Number(index)
  const step = `${name}#${
    known
      ? reconcileKeys(
          known.rows,
          known.keys,
          rows.map((one) => (isRecord(one) ? one : {})),
          () => -1,
        ).keys[row]
      : row
  }`
  const below = rows[row]
  return rest.length ? [step, ...stepsOfWay(isRecord(below) ? below : {}, rest, `${at}/${step}`, memory)] : [step]
}
