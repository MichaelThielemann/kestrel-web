import { describe, expect, it, vi } from 'vitest'
import { cutHeight } from './list-cut'

describe('cutHeight', () => {
  const rows = [15, 46, 77, 108]

  it('leaves a list alone that fits, without reading its lines', () => {
    const read = vi.fn(() => rows)
    expect(cutHeight(123, 123, read)).toBeUndefined()
    expect(cutHeight(123.6, 123, read)).toBeUndefined()
    expect(read).not.toHaveBeenCalled()
  })

  it('ends a longer list in the middle of the last line inside, also when it ends at the edge of a row', () => {
    expect(cutHeight(123, 100, () => rows)).toBe(77)
    expect(cutHeight(123, 92, () => rows)).toBe(77)
    expect(cutHeight(123, 77, () => rows)).toBe(77)
  })

  it('halves a line and not the gap between the two lines of a wrapped name', () => {
    expect(cutHeight(100, 70, () => [15, 40, 58, 85])).toBe(58)
    expect(cutHeight(100, 50, () => [15, 40, 58, 85])).toBe(40)
  })

  it('does not collapse a list whose first line is cut', () => {
    expect(cutHeight(123, 10, () => rows)).toBeUndefined()
  })
})
