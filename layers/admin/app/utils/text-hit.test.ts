import { describe, expect, it } from 'vitest'
import { textHit } from './text-hit'

const file = { filename: 'regatta.png', alt: 'Sailing boats at dusk', title: 'Evening race', description: null }

describe('textHit', () => {
  it('names the first text that contains the term, ignoring case', () => {
    expect(textHit(file, 'DUSK')).toBe('alt')
    expect(textHit(file, 'evening')).toBe('title')
  })

  it('names nothing when the file name matches or when there is no term', () => {
    expect(textHit(file, 'regatta')).toBeNull()
    expect(textHit(file, '  ')).toBeNull()
  })

  it('reports a text in another language when the file is listed but no shown text and no name contains the term', () => {
    expect(textHit(file, 'segelboote')).toBe('other')
  })
})
