import { describe, expect, it } from 'vitest'
import { copyRowMemory, restoreRowMemory, rowsAreStored, type RowMemory } from './row-memory'

const rowsOf = (...labels: string[]) => labels.map((label) => ({ label }))
const entry = (labels: string[], keys: number[], rest: Partial<RowMemory> = {}): RowMemory => ({ rows: rowsOf(...labels), keys, next: 9, open: [], ...rest })

describe('copyRowMemory', () => {
  it('gives the lists of the copy the keys of those they were copied from and leaves every other list alone', () => {
    const inner = entry(['a', 'b'], [4, 2], { copies: new Map([[4, 2]]) })
    const memory = new Map([['rows/rows#1/list', inner], ['rows/rows#1/list#4/deep', entry(['c'], [7])], ['rows/rows#12/list', entry(['d'], [3])]])
    copyRowMemory(memory, 'rows/rows#1', 'rows/rows#5')
    expect([...memory.keys()].slice(3)).toEqual(['rows/rows#5/list', 'rows/rows#5/list#4/deep'])
    expect(memory.get('rows/rows#5/list')).toEqual(inner)
    expect(memory.get('rows/rows#5/list')?.copies).not.toBe(inner.copies)
  })
})

describe('restoreRowMemory', () => {
  const stored = { rows: rowsOf('a', 'b'), keys: [0, 1] }

  it('brings rows and keys back, but not what is stored, which rows are open and which keys were given since', () => {
    const memory = new Map([['list', entry(['b'], [1], { stored, next: 12, open: [1], guessed: [], brought: [] })]])
    restoreRowMemory(memory, new Map([['list', entry(['a', 'x'], [0, 5], { stored, next: 6, guessed: [5], brought: [5] })], ['gone', entry(['c'], [0])]]))
    expect([...memory]).toEqual([['list', entry(['a', 'x'], [0, 5], { stored, copies: undefined, next: 12, open: [1], guessed: [5], brought: [5] })]])
  })

  it('takes the keys for certain once the rows were stored in between', () => {
    const memory = new Map([['list', entry(['x', 'b'], [5, 1], { stored, guessed: [5], brought: [5] })]])
    const before = new Map([['list', { ...entry(['x', 'b'], [5, 1], { stored, guessed: [5], brought: [5] }) }]])
    rowsAreStored(memory)
    restoreRowMemory(memory, before)
    expect(memory.get('list')).toMatchObject({ guessed: [], brought: [], stored: { keys: [5, 1] } })
  })
})
