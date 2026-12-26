import { describe, expect, it } from 'vitest'
import { reconcileKeys } from './repeater-keys'

function run(before: string[], after: string[]) {
  let next = 100
  const rows = before.map((label) => ({ label }))
  return reconcileKeys(rows, rows.map((_, i) => i), after.map((label) => ({ label })), () => next++)
}

describe('reconcileKeys', () => {
  it('lets every row keep its key when rows only change places', () => {
    expect(run(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual({ keys: [2, 0, 1], added: [], changed: [], inPlace: false })
  })

  it('lets an edited row keep the key at its place and names it as changed, in its place when nothing else did', () => {
    expect(run(['a', 'b', 'c'], ['a', 'B', 'c'])).toEqual({ keys: [0, 1, 2], added: [], changed: [1], inPlace: true })
    expect(run(['a', 'b', 'c'], ['A', 'B', 'c']).inPlace).toBe(false)
    expect(run(['a', 'b', 'c'], ['b', 'a', 'C']).inPlace).toBe(false)
    expect(run(['a', 'b', 'c'], ['a', 'C']).inPlace).toBe(false)
  })

  it('gives a row that was not there a new key and names it as added and changed', () => {
    expect(run(['a', 'b'], ['a', 'new', 'b'])).toEqual({ keys: [0, 100, 1], added: [100], changed: [100], inPlace: false })
  })

  it('drops the key of a removed row without touching the others', () => {
    expect(run(['a', 'b', 'c'], ['a', 'c'])).toEqual({ keys: [0, 2], added: [], changed: [], inPlace: false })
  })

  it('keeps the order of equal rows', () => {
    expect(run(['x', 'x'], ['x', 'x'])).toEqual({ keys: [0, 1], added: [], changed: [], inPlace: false })
  })
})
