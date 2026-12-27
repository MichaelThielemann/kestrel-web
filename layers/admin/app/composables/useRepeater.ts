import { ref } from 'vue'
import type { Ref } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { reorder } from '../utils/reorder'
import { useEchoGuard } from './useEchoGuard'
import { reconcileKeys } from '../utils/repeater-keys'
import { cloneDefault, emptyForField } from '../utils/edit-form'

/** What a value from outside did to the rows; see `reconcileKeys` for `added` and `changed`. */
export interface RowsReplaced {
  wasEmpty: boolean
  added: number[]
  changed: number[]
  /** Whether the keys are the ones the form had given these very rows, not found by comparing them. */
  known: boolean
}

interface KeptRows {
  rows: Record<string, unknown>[]
  keys: number[]
}

export interface UseRepeater {
  rows: Ref<Record<string, unknown>[]>
  keys: Ref<number[]>
  addRow: () => void
  removeRow: (i: number) => void
  move: (from: number, to: number) => void
  setCell: (i: number, key: string, val: unknown) => void
  insertRow: (at: number) => void
  duplicateRow: (i: number) => void
  /** Puts a removed row back under its old key. */
  restoreRow: (at: number, row: Record<string, unknown>, key: number) => void
  /** Calls `listener` after a value from outside replaced the rows. */
  onReplaced: (listener: (change: RowsReplaced) => void) => void
  /** The key the next new row gets. */
  nextKey: () => number
  /** What became of the rows of `saved` before the list came on screen. */
  atStart: Pick<RowsReplaced, 'added' | 'changed'>
}

export function useRepeater(
  model: Ref<Record<string, unknown>[] | null | undefined>,
  subFields: Ref<Record<string, FieldDef>>,
  saved?: KeptRows & { next?: number },
  /** Runs the write of a row action, so that the undo history can keep it apart from typing. */
  asStep: (write: () => void) => void = (write) => write(),
  /** The rows an undo or redo brings back with the keys they had, or those of the list itself. */
  kept: () => KeptRows | undefined = () => undefined,
): UseRepeater {
  let seq = saved ? Math.max(saved.next ?? 0, ...saved.keys.map((key) => key + 1)) : 0
  let replaced: ((change: RowsReplaced) => void) | undefined

  function cloneRows(v: unknown): Record<string, unknown>[] {
    if (!Array.isArray(v)) return []
    return boundaryCast<Record<string, unknown>[]>(v, 'json').map((r) => ({ ...r }))
  }

  const rows = ref<Record<string, unknown>[]>(cloneRows(model.value))
  const start = saved
    ? reconcileKeys(saved.rows, saved.keys, rows.value, () => seq++)
    : { keys: rows.value.map(() => seq++), added: [], changed: [] }
  const keys = ref<number[]>(start.keys)

  function emit(): void {
    model.value = rows.value.map((r) => ({ ...r }))
  }

  function reseed(v: Record<string, unknown>[] | null | undefined): void {
    const next = cloneRows(v)
    const wasEmpty = rows.value.length === 0
    const found = reconcileKeys(rows.value, keys.value, next, () => seq++)
    const before = kept()
    const known = before !== undefined && JSON.stringify(before.rows) === JSON.stringify(next)
    const keyOf = (key: number): number => (known ? (before.keys[found.keys.indexOf(key)] ?? key) : key)
    rows.value = next
    keys.value = found.keys.map(keyOf)
    replaced?.({ wasEmpty, added: found.added.map(keyOf), changed: found.changed.map(keyOf), known })
  }

  useEchoGuard(model, () => rows.value, reseed, [])

  function blankRow(): Record<string, unknown> {
    return Object.fromEntries(
      Object.keys(subFields.value).map((k) => {
        const field = subFields.value[k]!
        return [k, 'default' in field ? cloneDefault(field.default) : emptyForField(field)]
      }),
    )
  }

  function addRow(): void {
    rows.value = [...rows.value, blankRow()]
    keys.value = [...keys.value, seq++]
    asStep(emit)
  }

  function insertRow(at: number): void {
    const clamped = Math.max(0, Math.min(at, rows.value.length))
    const newRows = [...rows.value]
    const newKeys = [...keys.value]
    newRows.splice(clamped, 0, blankRow())
    newKeys.splice(clamped, 0, seq++)
    rows.value = newRows
    keys.value = newKeys
    asStep(emit)
  }

  function duplicateRow(i: number): void {
    if (i < 0 || i >= rows.value.length) return
    const clone = boundaryCast<Record<string, unknown>>(JSON.parse(JSON.stringify(rows.value[i])), 'json')
    const newRows = [...rows.value]
    const newKeys = [...keys.value]
    newRows.splice(i + 1, 0, clone)
    newKeys.splice(i + 1, 0, seq++)
    rows.value = newRows
    keys.value = newKeys
    asStep(emit)
  }

  function restoreRow(at: number, row: Record<string, unknown>, key: number): void {
    const clamped = Math.max(0, Math.min(at, rows.value.length))
    const newRows = [...rows.value]
    const newKeys = [...keys.value]
    newRows.splice(clamped, 0, row)
    newKeys.splice(clamped, 0, key)
    rows.value = newRows
    keys.value = newKeys
    asStep(emit)
  }

  function removeRow(i: number): void {
    rows.value = rows.value.filter((_, idx) => idx !== i)
    keys.value = keys.value.filter((_, idx) => idx !== i)
    asStep(emit)
  }

  function move(from: number, to: number): void {
    if (from === to || from < 0 || to < 0 || from >= rows.value.length || to >= rows.value.length) return
    rows.value = reorder(rows.value, from, to)
    keys.value = reorder(keys.value, from, to)
    asStep(emit)
  }

  function setCell(i: number, key: string, val: unknown): void {
    rows.value = rows.value.map((r, idx) => (idx === i ? { ...r, [key]: val } : r))
    emit()
  }

  const onReplaced = (listener: (change: RowsReplaced) => void) => {
    replaced = listener
  }

  return {
    rows,
    keys,
    nextKey: () => seq,
    atStart: start,
    addRow,
    removeRow,
    move,
    setCell,
    insertRow,
    duplicateRow,
    restoreRow,
    onReplaced,
  }
}
