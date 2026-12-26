import { toRaw } from 'vue'
import { richtextWords } from './block-tree'
import { reconcileKeys } from './repeater-keys'
import type { RowMemory } from './row-memory'

const COMPARED = 10_000

function wordsOf(value: unknown, words = new Set<string>()): Set<string> {
  if (typeof value === 'string') for (const word of richtextWords(value).toLowerCase().split(/\s+/)) words.add(word)
  else if (typeof value === 'number' || typeof value === 'boolean') words.add(String(value))
  else if (Array.isArray(value)) for (const entry of value) wordsOf(entry, words)
  else if (typeof value === 'object' && value !== null) for (const entry of Object.values(value)) wordsOf(entry, words)
  words.delete('')
  return words
}

function likeness(one: Set<string>, other: Set<string>): number {
  if (one.size + other.size === 0) return 0
  const [few, many] = one.size < other.size ? [one, other] : [other, one]
  return (2 * [...few].filter((word) => many.has(word)).length) / (one.size + other.size)
}

/** A row of the first list and what became of it in the second. */
export interface RowPair {
  from: number
  to: number
  /** The key the form gives both, where it knows the row. */
  key?: number
}

interface KeyedRow {
  at: number
  key: number | undefined
  sure: boolean
  own: boolean
}

function keyedRows(rows: readonly unknown[], known: Pick<RowMemory, 'rows' | 'keys' | 'guessed' | 'brought' | 'stored'> | undefined): KeyedRow[] {
  if (!known) return rows.map((_, at) => ({ at, key: undefined, sure: false, own: false }))
  const { keys, changed } = reconcileKeys(toRaw(known.rows), known.keys, rows, ((next) => () => next--)(-1))
  const guessed = new Set([...known.guessed ?? [], ...changed])
  const others = new Set([...known.stored?.keys ?? [], ...known.brought ?? []])
  return keys.map((key, at) => ({ at, key, sure: !guessed.has(key), own: key >= 0 && !others.has(key) }))
}

function byWords(before: readonly unknown[], after: readonly unknown[], from: readonly KeyedRow[], to: readonly KeyedRow[]): RowPair[] {
  const few = from.length * to.length <= COMPARED
  const now = few ? to.map((row) => ({ row, words: wordsOf(after[row.at]) })) : []
  const ranked = few
    ? from.flatMap((one) => {
        const words = wordsOf(before[one.at])
        return now.map(({ row, words: found }) => ({ one, other: row, like: likeness(words, found), same: Number(one.key === row.key) }))
      }).sort((a, b) => b.like - a.like || b.same - a.same || Math.abs(a.one.at - a.other.at) - Math.abs(b.one.at - b.other.at) || a.one.at - b.one.at)
    : from.flatMap((one, i) => (to[i] ? [{ one, other: to[i], like: 1 }] : []))
  const taken = new Set<KeyedRow>()
  return ranked.filter(({ one, other, like }) => {
    if (taken.has(one) || taken.has(other) || (one.sure && (other.sure || (other.own && like === 0)))) return false
    taken.add(one).add(other)
    return true
  }).map(({ one, other }) => ({ from: one.at, to: other.at }))
}

/**
 * The rows of `before` that are another row in `after`. The form knows its rows by the keys in `memory`, but those it
 * guessed for a value from outside; of the others, rows equal in both are left out wherever they moved, and the two
 * that share the most words belong together, or the nearest ones. A row the person added is one of `before` only when
 * they share words. A row of `before` without a partner was removed.
 */
export function changedRowPairs(before: readonly unknown[], after: readonly unknown[], memory?: RowMemory): RowPair[] {
  const rowsBefore = before.map((row) => JSON.stringify(row))
  const rowsAfter = after.map((row) => JSON.stringify(row))
  const now = keyedRows(after, memory)
  const places = new Map(now.flatMap(({ at, key, sure }) => (sure && key !== undefined ? [[key, at] as const] : [])))
  const old = keyedRows(before, memory?.stored)
  const placeOf = ({ key, sure }: KeyedRow): number | undefined => (sure && key !== undefined ? places.get(key) : undefined)
  const known = old.flatMap((row) => {
    const to = placeOf(row)
    return to === undefined || row.key === undefined ? [] : [{ from: row.at, to, key: row.key }]
  })
  const used = new Set(known.map(({ to }) => to))
  const equal = new Map<string, number[]>()
  rowsAfter.forEach((row, i) => { if (!used.has(i)) equal.set(row, [...equal.get(row) ?? [], i]) })
  const open = old.filter((row) => {
    if (placeOf(row) !== undefined) return false
    const same = equal.get(rowsBefore[row.at] ?? '')?.shift()
    if (same !== undefined) used.add(same)
    return same === undefined
  })
  const pairs = [...known.filter((pair) => rowsBefore[pair.from] !== rowsAfter[pair.to]), ...byWords(before, after, open, now.filter(({ at }) => !used.has(at)))]
  return pairs.sort((a, b) => a.from - b.from)
}
