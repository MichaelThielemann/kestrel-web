import type { RichtextLoss } from './richtext-loss'
import { charactersOf, inOrder, lostWays, nameOfWay, wordlessWays, type Characters } from './richtext/format-places'
import { bodyOf, NO_LOSS, objectsBeyond, removesAnything, without } from './richtext/gone-content'
import type { WordOp } from './revision-word-diff'

interface Version {
  body: HTMLElement
  characters: Characters
  placeInText: (at: number) => number
}

const compact = (text: string): string => text.replace(/\s+/g, '')

function versionOf(html: string, ops: readonly WordOp[], left: 'added' | 'removed'): Version {
  const body = bodyOf(html)
  const characters = charactersOf(body)
  return {
    body,
    characters,
    placeInText: inOrder(
      characters.text,
      compact(
        ops
          .filter(({ kind }) => kind !== left)
          .map(({ text }) => text)
          .join(''),
      ),
    ),
  }
}

function sameCharacters(ops: readonly WordOp[]): [first: number, second: number][] {
  const pairs: [number, number][] = []
  let first = 0
  let second = 0
  for (const { kind, text } of ops) {
    const { length } = compact(text)
    if (kind === 'same') for (let i = 0; i < length; i++) pairs.push([first + i, second + i])
    if (kind !== 'added') first += length
    if (kind !== 'removed') second += length
  }
  return pairs
}

function waysBeyond(one: Version, other: Version, pairs: ReadonlyMap<number, number>): string[] {
  const places = new Map(Array.from(other.characters.at, (_, i) => [other.placeInText(i), i]))
  const partner = (at: number): number | undefined => places.get(pairs.get(one.placeInText(at)) ?? -2)
  return [
    ...lostWays(one.characters, other.characters, partner),
    ...without(wordlessWays(one.body), wordlessWays(other.body)),
  ].map(nameOfWay)
}

/**
 * The pictures, tables, anchors and formats that only one of two versions of a rich text holds; `ops` compares their
 * plain texts, and formats are compared where the words are the same.
 */
export function richtextDifference(
  before: string,
  after: string,
  ops: readonly WordOp[],
): { gone?: RichtextLoss; come?: RichtextLoss } {
  if (typeof DOMParser === 'undefined') return {}
  const [first, second] = [versionOf(before, ops, 'added'), versionOf(after, ops, 'removed')]
  const pairs = sameCharacters(ops)
  const goneWays = waysBeyond(first, second, new Map(pairs))
  const comeWays = waysBeyond(second, first, new Map(pairs.map(([a, b]) => [b, a])))
  const gone = { ...NO_LOSS, ...objectsBeyond(first.body, second.body), formats: without(goneWays, comeWays) }
  const come = { ...NO_LOSS, ...objectsBeyond(second.body, first.body), formats: without(comeWays, goneWays) }
  return { ...(removesAnything(gone) ? { gone } : {}), ...(removesAnything(come) ? { come } : {}) }
}
