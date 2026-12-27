import { describe, expect, it } from 'vitest'
import {
  copyRowMemory,
  pointerOfSteps,
  restoreRowMemory,
  rowsAreStored,
  stepsOfWay,
  type RowMemory,
} from './row-memory'

const rowsOf = (...labels: string[]) => labels.map((label) => ({ label }))
const entry = (labels: string[], keys: number[], rest: Partial<RowMemory> = {}): RowMemory => ({
  rows: rowsOf(...labels),
  keys,
  next: 9,
  open: [],
  ...rest,
})

describe('copyRowMemory', () => {
  it('gives the lists of the copy the keys of those they were copied from and leaves every other list alone', () => {
    const inner = entry(['a', 'b'], [4, 2], { copies: new Map([[4, 2]]) })
    const memory = new Map([
      ['rows/rows#1/list', inner],
      ['rows/rows#1/list#4/deep', entry(['c'], [7])],
      ['rows/rows#12/list', entry(['d'], [3])],
    ])
    copyRowMemory(memory, 'rows/rows#1', 'rows/rows#5')
    expect([...memory.keys()].slice(3)).toEqual(['rows/rows#5/list', 'rows/rows#5/list#4/deep'])
    expect(memory.get('rows/rows#5/list')).toEqual(inner)
    expect(memory.get('rows/rows#5/list')?.copies).not.toBe(inner.copies)
  })
})

describe('stepsOfWay', () => {
  const values = {
    list: [
      { label: 'a', deep: [{ label: 'x' }] },
      { label: 'b', deep: [{ label: 'y' }, { label: 'z' }] },
    ],
  }
  const memory = new Map<string, RowMemory>([
    ['list/list', { rows: values.list, keys: [4, 7], next: 9, open: [] }],
    ['list/list#7/deep', { rows: values.list[1]!.deep, keys: [3, 1], next: 9, open: [] }],
  ])

  it('reads the row indexes of a place as the keys that lead back to it', () => {
    const steps = stepsOfWay(values, ['list', '1', 'deep', '1', 'label'], 'list', memory)
    expect(steps).toEqual(['list#7', 'deep#1', 'label'])
    expect(pointerOfSteps(values, steps, 'list', memory)).toBe('/list/1/deep/1/label')
    expect(stepsOfWay(values, ['title'], 'title', memory)).toEqual(['title'])
  })

  it('takes the indexes for the rows of a list that was not on screen yet, and no known key for a new row', () => {
    expect(stepsOfWay(values, ['list', '0', 'deep', '0', 'label'], 'list', new Map())).toEqual([
      'list#0',
      'deep#0',
      'label',
    ])
    expect(stepsOfWay({ list: [{ label: 'new' }, ...values.list] }, ['list', '0', 'label'], 'list', memory)).toEqual([
      'list#-1',
      'label',
    ])
  })
})

describe('restoreRowMemory', () => {
  const stored = { rows: rowsOf('a', 'b'), keys: [0, 1] }

  it('brings rows and keys back, but not what is stored, which rows are open and which keys were given since', () => {
    const memory = new Map([['list', entry(['b'], [1], { stored, next: 12, open: [1], guessed: [], brought: [] })]])
    restoreRowMemory(
      memory,
      new Map([
        ['list', entry(['a', 'x'], [0, 5], { stored, next: 6, guessed: [5], brought: [5] })],
        ['gone', entry(['c'], [0])],
      ]),
    )
    expect([...memory]).toEqual([
      [
        'list',
        entry(['a', 'x'], [0, 5], { stored, copies: undefined, next: 12, open: [1], guessed: [5], brought: [5] }),
      ],
    ])
  })

  it('takes the keys for certain once the rows were stored in between', () => {
    const memory = new Map([['a/list', entry(['x', 'b'], [5, 1], { stored, guessed: [5], brought: [5] })]])
    const before = new Map([['a/list', { ...entry(['x', 'b'], [5, 1], { stored, guessed: [5], brought: [5] }) }]])
    rowsAreStored(memory, () => ({ list: rowsOf('x', 'b') }))
    restoreRowMemory(memory, before)
    expect(memory.get('a/list')).toMatchObject({ guessed: [], brought: [], stored: { keys: [5, 1] } })
  })
})

describe('rowsAreStored', () => {
  const stored = { rows: rowsOf('a', 'b'), keys: [0, 1] }
  const unsaved = () => new Map([['x/list', entry(['b2', 'c'], [1, 5], { stored, guessed: [1], brought: [5] })]])

  it('keeps the keys of the stored rows while the form holds others that are not saved', () => {
    const memory = unsaved()
    rowsAreStored(memory, () => ({ list: rowsOf('a', 'b') }))
    expect(memory.get('x/list')).toMatchObject({ keys: [1, 5], guessed: [1], brought: [5], stored })
  })

  it('takes the keys the rows had when they were sent, while the form goes on', () => {
    const memory = unsaved()
    rowsAreStored(
      memory,
      () => ({ list: rowsOf('b1', 'c') }),
      new Map([['x/list', entry(['b1', 'c'], [1, 5], { stored, brought: [5] })]]),
    )
    expect(memory.get('x/list')).toMatchObject({
      keys: [1, 5],
      guessed: [1],
      brought: [],
      stored: { rows: rowsOf('b1', 'c'), keys: [1, 5] },
    })
  })

  it('finds rows someone else changed by comparing them, and marks the keys it had to guess', () => {
    const memory = unsaved()
    rowsAreStored(memory, () => ({ list: rowsOf('z', 'b', 'y') }))
    expect(memory.get('x/list')).toMatchObject({
      guessed: [1],
      brought: [5],
      stored: { rows: rowsOf('z', 'b', 'y'), keys: [0, 1, -1], guessed: [0, -1] },
    })
  })

  it('reads the lists in rows by the keys of the rows around them, and leaves a list that is not stored alone', () => {
    const inner = entry(['q'], [0])
    const memory = new Map([['x/list#7/deep', entry(['n'], [0], { stored })], ['x/list#1/deep', inner], ...unsaved()])
    rowsAreStored(memory, (scope) =>
      scope === 'x' ? { list: [{ label: 'a' }, { label: 'b', deep: rowsOf('q') }] } : undefined,
    )
    expect(memory.get('x/list')?.stored?.keys).toEqual([0, 1])
    expect(memory.get('x/list#1/deep')?.stored).toEqual({ rows: rowsOf('q'), keys: [0] })
    expect(memory.get('x/list#7/deep')?.stored).toEqual(stored)
  })
})
