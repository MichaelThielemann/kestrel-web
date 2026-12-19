import { describe, expect, it } from 'vitest'
import { hiddenFromRow, overflows } from './row-fit'

const boxes = [
  { id: 'a', right: 80 },
  { id: 'b', right: 170 },
  { id: 'c', right: 260 },
  { id: 'd', right: 350 },
]

describe('hiddenFromRow', () => {
  it('keeps every tab when the row is wide enough', () => {
    expect(hiddenFromRow(boxes, 350, 120)).toEqual([])
    expect(hiddenFromRow(boxes, 400, 120)).toEqual([])
  })

  it('moves the tabs that reach into the room of the menu trigger', () => {
    expect(hiddenFromRow(boxes, 340, 70)).toEqual(['d'])
    expect(hiddenFromRow(boxes, 300, 100)).toEqual(['c', 'd'])
  })

  it('moves every tab when not even the first one fits next to the trigger', () => {
    expect(hiddenFromRow(boxes, 120, 100)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('does not depend on anything but the widths', () => {
    expect(hiddenFromRow(boxes, 300, 100)).toEqual(hiddenFromRow([...boxes], 300, 100))
    expect(hiddenFromRow([], 300, 100)).toEqual([])
  })
})

describe('overflows', () => {
  it('tells whether the natural width exceeds the room, ignoring sub-pixel noise', () => {
    expect(overflows(200, 200)).toBe(false)
    expect(overflows(200.4, 200)).toBe(false)
    expect(overflows(201, 200)).toBe(true)
  })
})
