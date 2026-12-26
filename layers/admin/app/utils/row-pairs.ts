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

/** An entry of a list, by its index and what it holds. */
export interface Candidate {
  at: number
  value: unknown
}

/**
 * Finds for each of `before` the one of `after` it became. `score` rates how well two belong together from how alike
 * their words are, 0 to 1, and answers null for two that do not; the best rated go together, of equal ones the nearest,
 * and each is taken once.
 */
export function pairedByWords<From extends Candidate, To extends Candidate>(before: readonly From[], after: readonly To[], score: (one: From, other: To, like: number) => number | null): [From, To][] {
  const rated = (one: From, other: To, like: number) => {
    const rate = score(one, other, like)
    return rate === null ? [] : [{ one, other, rate }]
  }
  const few = before.length * after.length <= COMPARED
  const now = few ? after.map((other) => ({ other, words: wordsOf(other.value) })) : []
  const ranked = few
    ? before.flatMap((one) => {
        const words = wordsOf(one.value)
        return now.flatMap(({ other, words: found }) => rated(one, other, likeness(words, found)))
      }).sort((a, b) => b.rate - a.rate || Math.abs(a.one.at - a.other.at) - Math.abs(b.one.at - b.other.at) || a.one.at - b.one.at)
    : before.flatMap((one, i) => (after[i] ? rated(one, after[i], 1) : []))
  const taken = new Set<Candidate>()
  return ranked.flatMap(({ one, other }) => {
    if (taken.has(one) || taken.has(other)) return []
    taken.add(one).add(other)
    return [[one, other]]
  })
}

/** The first of `stored` that `name` goes back to through `copies`, null when it began as a new one, undefined when that is not known. */
export function copySource<Name>(name: Name, copies: ReadonlyMap<Name, Name | null>, stored: { has: (name: Name) => boolean }): Name | null | undefined {
  let from = copies.get(name)
  while (from !== undefined && from !== null && !stored.has(from)) from = copies.get(from)
  return from
}

/** A row of the first list and what became of it in the second. */
export interface RowPair {
  from: number
  to: number
  /** The key the form gives the row it became, where it knows that one. */
  key?: number
}

interface KeyedRow extends Candidate {
  key: number | undefined
  sure: boolean
  own: boolean
  copyOf?: number | null
}

function keyedRows(rows: readonly unknown[], known: Pick<RowMemory, 'rows' | 'keys' | 'guessed' | 'brought' | 'copies' | 'stored'> | undefined): KeyedRow[] {
  if (!known) return rows.map((value, at) => ({ at, value, key: undefined, sure: false, own: false }))
  const { keys, changed } = reconcileKeys(toRaw(known.rows), known.keys, rows, ((next) => () => next--)(-1))
  const guessed = new Set([...known.guessed ?? [], ...changed])
  const stored = new Set(known.stored?.keys)
  const brought = new Set(known.brought)
  return keys.map((key, at) => ({
    at, value: rows[at], key, sure: !guessed.has(key), own: key >= 0 && !stored.has(key) && !brought.has(key),
    copyOf: known.copies && copySource(key, known.copies, stored),
  }))
}

const SAME_KEY = 1e-6
const COPY = 2

function rowScore(one: KeyedRow, other: KeyedRow, like: number): number | null {
  if (one.key !== undefined && other.copyOf === one.key) return COPY
  if (one.sure && (other.sure || (other.own && like === 0))) return null
  return one.key === other.key ? like + SAME_KEY : like
}

/**
 * The rows of `before` that are another row in `after`. The form knows its rows by the keys in `memory`, but those it
 * guessed for a value from outside; of the others, rows equal in both are left out wherever they moved, and the two
 * that share the most words belong together, or the nearest ones. The copy of a removed row stands for it; any other
 * row the person added does so only when its key is guessed and they share words. A row of
 * `before` without a partner was removed.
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
  const paired = pairedByWords(open, now.filter(({ at }) => !used.has(at)), rowScore)
  return [
    ...known.filter((pair) => rowsBefore[pair.from] !== rowsAfter[pair.to]),
    ...paired.map(([one, other]) => ({ from: one.at, to: other.at, ...(other.copyOf !== undefined && other.copyOf === one.key ? { key: other.key } : {}) })),
  ].sort((a, b) => a.from - b.from || a.to - b.to)
}
