import { describe, expect, it } from 'vitest'
import { evenColumns } from './even-columns'

describe('evenColumns', () => {
  it('spreads eight cards as four and four where six would fit', () => {
    expect(evenColumns(900, 144, 8)).toBe(4)
  })

  it('keeps one line where all of them fit and two columns on a phone', () => {
    expect(evenColumns(1240, 144, 8)).toBe(8)
    expect(evenColumns(330, 144, 8)).toBe(2)
    expect(evenColumns(330, 144, 7)).toBe(2)
  })

  it('takes one column where not even one item fits and none without a measure', () => {
    expect(evenColumns(100, 144, 3)).toBe(1)
    expect(evenColumns(0, 144, 3)).toBeNull()
  })
})
