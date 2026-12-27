import { describe, expect, it } from 'vitest'
import { holdsString } from './holds-string'

describe('holdsString', () => {
  const document = {
    title: 'Start',
    hero: 'img-1',
    body: [
      { id: 'b1', type: 'gallery', props: { images: ['img-2', 'img-3'] } },
      {
        id: 'b2',
        type: 'columns',
        children: [{ id: 'b3', type: 'image', props: { image: 'img-4', alt: 'img-5 caption' } }],
      },
    ],
    seo: null,
    count: 3,
  }

  it('finds an id in a top-level field, in a list of a block and in a nested block', () => {
    expect(holdsString(document, 'img-1')).toBe(true)
    expect(holdsString(document, 'img-3')).toBe(true)
    expect(holdsString(document, 'img-4')).toBe(true)
  })

  it('does not count an id that only appears inside a longer text', () => {
    expect(holdsString(document, 'img-5')).toBe(false)
  })

  it('answers false for an id the value does not hold, and for values without strings', () => {
    expect(holdsString(document, 'img-9')).toBe(false)
    expect(holdsString(null, 'img-1')).toBe(false)
    expect(holdsString(42, 'img-1')).toBe(false)
  })
})
