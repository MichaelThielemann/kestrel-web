import { describe, expect, it } from 'vitest'
import { nameParts } from './name-parts'

describe('nameParts', () => {
  it('splits after separators and keeps every character', () => {
    const name = 'Aussenansicht-des_Gebaeudes.final/v3.png'
    const parts = nameParts(name)
    expect(parts).toEqual(['Aussenansicht-', 'des_', 'Gebaeudes.', 'final/', 'v3.png'])
    expect(parts.join('')).toBe(name)
  })

  it('keeps the extension with the part before its dot', () => {
    expect(nameParts('Titelbild-Startseite.png')).toEqual(['Titelbild-', 'Startseite.png'])
    expect(nameParts('archive.tar.gz')).toEqual(['archive.', 'tar.gz'])
  })

  it('splits an e-mail address after its sign and its hyphens', () => {
    expect(nameParts('ada-marie@example-company.org')).toEqual(['ada-', 'marie@', 'example-', 'company.org'])
  })

  it('returns a name without separators as one part and an empty name as one empty part', () => {
    expect(nameParts('Gruppenfoto')).toEqual(['Gruppenfoto'])
    expect(nameParts('')).toEqual([''])
  })
})
