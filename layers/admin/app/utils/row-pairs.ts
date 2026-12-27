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
export function pairedByWords<From extends Candidate, To extends Candidate>(
  before: readonly From[],
  after: readonly To[],
  score: (one: From, other: To, like: number) => number | null,
): [From, To][] {
  const rated = (one: From, other: To, like: number) => {
    const rate = score(one, other, like)
    return rate === null ? [] : [{ one, other, rate }]
  }
  const few = before.length * after.length <= COMPARED
  const now = few ? after.map((other) => ({ other, words: wordsOf(other.value) })) : []
  const ranked = few
    ? before
        .flatMap((one) => {
          const words = wordsOf(one.value)
          return now.flatMap(({ other, words: found }) => rated(one, other, likeness(words, found)))
        })
        .sort(
          (a, b) =>
            b.rate - a.rate || Math.abs(a.one.at - a.other.at) - Math.abs(b.one.at - b.other.at) || a.one.at - b.one.at,
        )
    : before.flatMap((one, i) => (after[i] ? rated(one, after[i], 1) : []))
  const taken = new Set<Candidate>()
  return ranked.flatMap(({ one, other }) => {
    if (taken.has(one) || taken.has(other)) return []
    taken.add(one).add(other)
    return [[one, other]]
  })
}

/** The first of `stored` that `name` goes back to through `copies`, null when it began as a new one, undefined when that is not known. */
export function copySource<Name>(
  name: Name,
  copies: ReadonlyMap<Name, Name | null>,
  stored: { has: (name: Name) => boolean },
): Name | null | undefined {
  let from = copies.get(name)
  while (from !== undefined && from !== null && !stored.has(from)) from = copies.get(from)
  return from
}

/** A row that a stored one became, or a copy of it. */
export interface RowHeir {
  at: number
  /** The key the form gives it, where it knows the row. */
  key?: number
  changed: boolean
}

interface KeyedRow extends Candidate {
  key: number | undefined
  sure: boolean
  own: boolean
  copyOf?: number | null
}

function keyedRows(
  rows: readonly unknown[],
  known: Pick<RowMemory, 'rows' | 'keys' | 'guessed' | 'brought' | 'copies' | 'stored'> | undefined,
): KeyedRow[] {
  if (!known) return rows.map((value, at) => ({ at, value, key: undefined, sure: false, own: false }))
  const { keys, changed } = reconcileKeys(
    toRaw(known.rows),
    known.keys,
    rows,
    (
      (next) => () =>
        next--
    )(-1),
  )
  const guessed = new Set([...(known.guessed ?? []), ...changed])
  const stored = new Set(known.stored?.keys)
  const brought = new Set(known.brought)
  return keys.map((key, at) => ({
    at,
    value: rows[at],
    key: key < 0 ? undefined : key,
    sure: !guessed.has(key),
    own: key >= 0 && !stored.has(key) && !brought.has(key),
    copyOf: known.copies && copySource(key, known.copies, stored),
  }))
}

const SAME_KEY = 1e-6

function rowScore(one: KeyedRow, other: KeyedRow, like: number): number | null {
  if (one.sure && (other.sure || (other.own && like === 0))) return null
  return other.key !== undefined && (one.key === other.key || one.key === other.copyOf) ? like + SAME_KEY : like
}

/**
 * For each row of `before` the ones of `after` that stand for it: the row it became first, then its copies. The form
 * knows its rows by the keys in `memory`, but those it guessed for a value from outside. For a row without its key and
 * without a copy an equal one stands wherever it moved, else the one that shares the most words with it, or the nearest;
 * a row the person added does so only when its key is guessed and they share words. A row of `before` that nothing
 * stands for was removed.
 */
export function rowHeirs(before: readonly unknown[], after: readonly unknown[], memory?: RowMemory): RowHeir[][] {
  const texts = after.map((row) => JSON.stringify(row))
  const old = keyedRows(before, memory?.stored).map((row) => ({
    ...row,
    text: JSON.stringify(row.value),
    heirs: new Set<KeyedRow>(),
  }))
  const now = keyedRows(after, memory)
  const used = new Set<KeyedRow>()
  const take = (one: (typeof old)[number], other: KeyedRow): void => {
    one.heirs.add(other)
    used.add(other)
  }
  const byKey = new Map(old.flatMap((row) => (row.sure && row.key !== undefined ? [[row.key, row] as const] : [])))
  const lineage = (copies: boolean) => {
    for (const other of now) {
      const one = other.sure && !used.has(other) ? byKey.get((copies ? other.copyOf : other.key) ?? NaN) : undefined
      if (one) take(one, other)
    }
  }
  lineage(false)
  lineage(true)
  const equal = new Map<string, KeyedRow[]>()
  for (const other of now)
    if (!used.has(other)) equal.set(texts[other.at] ?? '', [...(equal.get(texts[other.at] ?? '') ?? []), other])
  for (const one of old) {
    const same = one.heirs.size === 0 ? equal.get(one.text)?.shift() : undefined
    if (same) take(one, same)
  }
  for (const [one, other] of pairedByWords(
    old.filter(({ heirs }) => heirs.size === 0),
    now.filter((row) => !used.has(row)),
    rowScore,
  ))
    take(one, other)
  return old.map(({ heirs, text }) =>
    [...heirs].map(({ at, key }) => ({
      at,
      changed: texts[at] !== text,
      ...(key === undefined || key < 0 ? {} : { key }),
    })),
  )
}
