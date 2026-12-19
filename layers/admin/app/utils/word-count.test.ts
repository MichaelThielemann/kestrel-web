import { describe, expect, it } from 'vitest'
import { countWords } from './word-count'

describe('countWords', () => {
  it('counts nothing in an empty or blank text', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('  \n ')).toBe(0)
  })

  it('counts words, not punctuation', () => {
    expect(countWords('Wir bauen Seiten.', 'de')).toBe(3)
    expect(countWords('one, two - three!', 'en')).toBe(3)
  })

  it('survives an invalid language tag', () => {
    expect(countWords('a b', 'not a tag')).toBe(2)
  })
})
