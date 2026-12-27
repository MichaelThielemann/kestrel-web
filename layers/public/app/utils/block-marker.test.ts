import { describe, it, expect } from 'vitest'
import { blockSelectAttrs } from './block-marker'

describe('blockSelectAttrs', () => {
  it('marks a block as an unselected button with its name', () => {
    expect(blockSelectAttrs(false, 'Gallery, position 1')).toEqual({
      type: 'button',
      'aria-pressed': 'false',
      'aria-label': 'Gallery, position 1',
    })
  })

  it('marks a selected block as pressed', () => {
    expect(blockSelectAttrs(true, 'Gallery, position 1')).toMatchObject({ 'aria-pressed': 'true' })
  })
})
