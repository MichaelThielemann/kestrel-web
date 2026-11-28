import { describe, expect, it } from 'vitest'
import { parseMediaTypeFilter, suggestFolderName } from './library'

describe('parseMediaTypeFilter', () => {
  it('accepts each of the declared type filter values', () => {
    expect(parseMediaTypeFilter('all')).toBe('all')
    expect(parseMediaTypeFilter('image')).toBe('image')
    expect(parseMediaTypeFilter('video')).toBe('video')
    expect(parseMediaTypeFilter('other')).toBe('other')
  })

  it('falls back to "all" for an unknown value', () => {
    expect(parseMediaTypeFilter('nonsense')).toBe('all')
    expect(parseMediaTypeFilter(undefined)).toBe('all')
    expect(parseMediaTypeFilter(42)).toBe('all')
  })
})

describe('suggestFolderName', () => {
  it('spells out umlauts and turns spaces into dashes', () => {
    expect(suggestFolderName('Bürger')).toBe('Buerger')
    expect(suggestFolderName('Fotos Sommer')).toBe('Fotos-Sommer')
    expect(suggestFolderName('  Präsentation 2026 ')).toBe('Praesentation-2026')
    expect(suggestFolderName('Bürger'.normalize('NFD'))).toBe('Buerger')
  })

  it('offers nothing for a valid name or when no valid name results', () => {
    expect(suggestFolderName('Buerger')).toBeNull()
    expect(suggestFolderName('Bürger!')).toBeNull()
    expect(suggestFolderName('日本')).toBeNull()
    expect(suggestFolderName('..')).toBeNull()
  })
})
