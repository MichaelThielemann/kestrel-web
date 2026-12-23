import { describe, expect, it } from 'vitest'
import { nameTabSide } from './name-tab'

describe('nameTabSide', () => {
  it('keeps the tab inside a block of three tab heights and more', () => {
    expect(nameTabSide(0, 60, 20)).toBe('inside')
  })

  it('puts it on top of a lower block with room above', () => {
    expect(nameTabSide(20, 59, 20)).toBe('above')
  })

  it('puts it below a lower block at the top of the page', () => {
    expect(nameTabSide(19, 59, 20)).toBe('below')
  })

  it('counts in preview pixels, which grow as the preview shrinks', () => {
    expect(nameTabSide(100, 80, 40)).toBe('above')
  })
})
