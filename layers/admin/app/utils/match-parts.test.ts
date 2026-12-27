import { describe, expect, it } from 'vitest'
import { matchParts } from './match-parts'

describe('matchParts', () => {
  it('returns the label whole when there is no term', () => {
    expect(matchParts('Landing page', '')).toEqual([{ text: 'Landing page', match: false }])
    expect(matchParts('Landing page', '   ')).toEqual([{ text: 'Landing page', match: false }])
  })

  it('returns the label whole when the term does not occur', () => {
    expect(matchParts('Landing page', 'zzz')).toEqual([{ text: 'Landing page', match: false }])
  })

  it('marks a match in the middle and keeps the original case of the label', () => {
    expect(matchParts('Kontaktseite', 'SEITE')).toEqual([
      { text: 'Kontakt', match: false },
      { text: 'seite', match: true },
    ])
    expect(matchParts('Standardseite', 'dard')).toEqual([
      { text: 'Stan', match: false },
      { text: 'dard', match: true },
      { text: 'seite', match: false },
    ])
  })

  it('marks every occurrence', () => {
    expect(matchParts('ababab', 'ab')).toEqual([
      { text: 'ab', match: true },
      { text: 'ab', match: true },
      { text: 'ab', match: true },
    ])
  })

  it('trims the term', () => {
    expect(matchParts('Über uns', ' uns ')).toEqual([
      { text: 'Über ', match: false },
      { text: 'uns', match: true },
    ])
  })

  it('leaves a label whose lower case has another length unmarked', () => {
    expect(matchParts('İstanbul', 'stan')).toEqual([{ text: 'İstanbul', match: false }])
  })
})
