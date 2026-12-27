import { describe, expect, it } from 'vitest'
import type { RowMemory } from './row-memory'
import { rowHeirs } from './row-pairs'

const changedPairs = (...given: Parameters<typeof rowHeirs>) =>
  rowHeirs(...given).flatMap(([first], from) => (first?.changed ? [{ from, to: first.at, key: first.key }] : []))
const pairs = (...given: Parameters<typeof rowHeirs>) => changedPairs(...given).map(({ from, to }) => [from, to])
const row = (text: string, more: Record<string, unknown> = {}) => ({ text: `<p>${text}</p>`, ...more })

describe('rowHeirs', () => {
  it('pairs the one changed row and leaves out the equal ones', () => {
    expect(pairs([row('one'), row('two'), row('three')], [row('one'), row('two more'), row('three')])).toEqual([[1, 1]])
  })

  it('finds nothing where rows only moved, were added or were removed', () => {
    expect(pairs([row('one'), row('two')], [row('two'), row('one')])).toEqual([])
    expect(pairs([row('one')], [row('new'), row('one')])).toEqual([])
    expect(pairs([row('one'), row('two')], [row('two')])).toEqual([])
  })

  it('counts equal rows one by one', () => {
    expect(pairs([row('same'), row('same')], [row('same'), row('same changed')])).toEqual([[1, 1]])
    expect(pairs([row('same'), row('same')], [row('same')])).toEqual([])
  })

  it('follows a row that was changed and moved by its words', () => {
    expect(
      pairs(
        [row('the harbour opens at nine'), row('lockers at the gate')],
        [row('lockers at the south gate'), row('the harbour opens at ten')],
      ),
    ).toEqual([
      [0, 1],
      [1, 0],
    ])
  })

  it('takes the row whose words are gone for the removed one', () => {
    expect(
      pairs([row('the harbour opens at nine'), row('lockers at the gate')], [row('lockers at the south gate')]),
    ).toEqual([[1, 0]])
  })

  it('reads the other values of a row as well', () => {
    expect(
      pairs(
        [row('', { place: 'Harbour', n: 3 }), row('', { place: 'Gate', n: 4 })],
        [row('Gate word', { place: 'Gate', n: 4 })],
      ),
    ).toEqual([[1, 0]])
  })

  it('pairs rows without a word in common by their place', () => {
    expect(pairs([row('one'), row('two')], [row('three'), row('four')])).toEqual([
      [0, 0],
      [1, 1],
    ])
    expect(pairs([row('one')], [row('')])).toEqual([[0, 0]])
  })

  it('takes many rows that all changed in their order', () => {
    const before = Array.from({ length: 200 }, (_, i) => row(`before ${i}`))
    const after = Array.from({ length: 150 }, (_, i) => row(`after ${i}`))
    const found = pairs(before, after)
    expect(found).toHaveLength(150)
    expect(found[149]).toEqual([149, 149])
  })

  describe('of a repeater the form knows', () => {
    const memory = (
      stored: Record<string, unknown>[],
      keys: number[],
      rows: Record<string, unknown>[],
      left: number[],
      guessed: number[] = [],
      brought: number[] = [],
    ): RowMemory => ({ stored: { rows: stored, keys }, rows, keys: left, guessed, brought, next: 9, open: [] })
    const old = [row(''), row('gate'), row('quay')]

    it('follows each row by its key whatever its words became', () => {
      const now = [row('quay'), row('gate and quay')]
      expect(changedPairs(old, now, memory(old, [0, 1, 2], now, [2, 0]))).toEqual([{ from: 0, to: 1, key: 0 }])
    })

    it('takes a row without its key for removed, not for one that is new', () => {
      const now = [row('gate'), row('quay'), row('')]
      expect(pairs(old, [row('gate more')], memory(old, [0, 1, 2], [row('gate more')], [5]))).toEqual([])
      expect(pairs(old, now, memory(old, [0, 1, 2], now, [1, 2, 5]))).toEqual([])
    })

    it('goes by the words of a row a value from outside brought back under another key', () => {
      const back = [row('gate more')]
      expect(changedPairs(old, back, memory(old, [0, 1, 2], back, [5], [5], [5]))).toEqual([{ from: 1, to: 0, key: 5 }])
      const beside = [row('gate by night'), row('gate more')]
      expect(pairs(old, beside, memory(old, [0, 1, 2], beside, [5, 6], [6], [6]))).toEqual([[1, 1]])
    })

    it('goes by the words of the rows a value from outside replaced, not by the places their keys come from', () => {
      const swapped = [row('gate'), row('quay more'), row('gate more')]
      expect(pairs(old, swapped, memory(old, [0, 1, 2], swapped, [1, 0, 2], [0, 2]))).toEqual([
        [0, 2],
        [2, 1],
      ])
    })

    it('takes the row with the same key of those with no word in common', () => {
      const now = [row('harbour')]
      expect(pairs(old, now, memory(old, [0, 1, 2], now, [2], [2]))).toEqual([[2, 0]])
    })

    it('takes a new row whose typing was undone for a deleted one only when they share words', () => {
      const stored = [row('gate'), row('quay')]
      const typed = (text: string) => [row('quay'), row(text)]
      expect(pairs(stored, typed('harbour'), memory(stored, [0, 1], typed('harbour'), [1, 5], [5]))).toEqual([])
      expect(pairs(stored, typed('harbour'), memory(stored, [0, 1], typed('harbour more'), [1, 5]))).toEqual([])
      expect(pairs(stored, typed('gate more'), memory(stored, [0, 1], typed('gate more'), [1, 5], [5]))).toEqual([
        [0, 1],
      ])
      expect(pairs(stored, typed('harbour'), memory(stored, [0, 1], typed('harbour'), [1, 5], [5], [5]))).toEqual([
        [0, 1],
      ])
    })

    it('takes the copy of a deleted row for that row, whatever its words became, and leaves one that is new alone', () => {
      const stored = [row(''), row('gate')]
      const now = [row('gate'), row('harbour')]
      const known = memory(stored, [0, 1], now, [1, 6])
      expect(
        changedPairs(stored, now, {
          ...known,
          copies: new Map([
            [5, 0],
            [6, 5],
          ]),
        }),
      ).toEqual([{ from: 0, to: 1, key: 6 }])
      expect(pairs(stored, now, known)).toEqual([])
      expect(
        pairs(stored, [row(''), row('gate'), row('harbour')], {
          ...memory(stored, [0, 1], [row(''), row('gate'), row('harbour')], [0, 1, 6]),
          copies: new Map([[6, 0]]),
        }),
      ).toEqual([])
    })

    it('goes by the words of rows that were replaced while the form did not show them', () => {
      expect(pairs(old, [row('gate more')], memory(old, [0, 1, 2], [row('quay')], [2]))).toEqual([[1, 0]])
    })

    it('goes by the words of a stored row the form never showed', () => {
      const now = [row('gate more'), row('quay')]
      expect(changedPairs([row('gate'), row('quay')], now, memory([row('quay')], [2], now, [1, 2]))).toEqual([
        { from: 0, to: 0, key: 1 },
      ])
    })
  })
})
