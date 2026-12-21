import { describe, expect, it } from 'vitest'
import { DEFAULT_PER_PAGE, PER_PAGE_CANDIDATES, clampPerPage, perPageOptionsFor } from './list-limits'

describe('page sizes a list route serves', () => {
  it.each([
    [100, [25, 50, 100]],
    [200, [25, 50, 100, 200]],
    [500, [25, 50, 100, 200, 250, 500]],
    [10, [10]],
  ])('offers for a served maximum of %i the sizes %j', (maximum, expected) => {
    expect(perPageOptionsFor(maximum)).toEqual(expected)
  })

  it('offers only candidates, never above the served maximum', () => {
    for (const maximum of [30, 100, 199, 200, 499, 500, 5000]) {
      for (const size of perPageOptionsFor(maximum)) expect(PER_PAGE_CANDIDATES).toContain(size)
      expect(Math.max(...perPageOptionsFor(maximum))).toBeLessThanOrEqual(maximum)
    }
  })

  it.each([
    [500, 100, 100],
    [500, 200, 200],
    [500, 500, 500],
    [250, 200, 200],
    [37, 100, 37],
  ])('reads a stored size of %i as %i... with a served maximum of %i', (stored, maximum, expected) => {
    expect(clampPerPage(stored, maximum)).toBe(expected)
  })

  it('falls back to the default size for a value that is no number, and to the maximum when that is smaller', () => {
    expect(clampPerPage('abc', 100)).toBe(DEFAULT_PER_PAGE)
    expect(clampPerPage('abc', 10)).toBe(10)
  })
})
