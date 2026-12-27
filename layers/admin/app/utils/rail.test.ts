import { describe, expect, it } from 'vitest'
import { nextRailStop, railWidthLimit } from './rail'

describe('admin rail widths', () => {
  it.each([
    [1440, 320],
    [960, 320],
    [700, 233],
    [640, 213],
    [400, 176],
  ])('shows at most a third of a %s px viewport inside the range: %s', (viewport, limit) => {
    expect(railWidthLimit(viewport)).toBe(limit)
  })

  it.each([
    [176, 208],
    [208, 264],
    [264, 320],
    [320, 176],
    [240, 264],
  ])('steps from %s to %s on a click', (from, to) => {
    expect(nextRailStop(from, 320)).toBe(to)
  })

  it('stops at the limit of a narrow window and starts over from there', () => {
    expect(nextRailStop(208, 233)).toBe(233)
    expect(nextRailStop(233, 233)).toBe(176)
  })
})
