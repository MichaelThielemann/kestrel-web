import { describe, expect, it } from 'vitest'
import { humanizeSize, isValidFolderName, parseMediaTypeFilter, safeFolderSegment, suggestFolderName } from './library'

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

describe('safeFolderSegment', () => {
  it('spells out umlauts and turns other characters into dashes', () => {
    expect(safeFolderSegment('Präsentation 2026')).toBe('Praesentation-2026')
    expect(safeFolderSegment('Fotos Sommer')).toBe('Fotos-Sommer')
    expect(safeFolderSegment('Größe & Maß')).toBe('Groesse-Mass')
    expect(safeFolderSegment('Café')).toBe('Cafe')
  })

  it('treats composed and decomposed input alike', () => {
    expect(safeFolderSegment('Präsentation'.normalize('NFD'))).toBe('Praesentation')
  })

  it('does not reduce umlauts to dashes', () => {
    expect(safeFolderSegment('Präsentation')).not.toBe('Pr-sentation')
  })

  it('trims leading dots and dashes and falls back to "folder"', () => {
    expect(safeFolderSegment('.hidden')).toBe('hidden')
    expect(safeFolderSegment('..')).toBe('folder')
    expect(safeFolderSegment('日本')).toBe('folder')
    expect(safeFolderSegment('')).toBe('folder')
  })

  it('always gives a valid folder name', () => {
    for (const name of ['Präsentation 2026', '..', '.', '///', '日本語', 'a b', '  ']) expect(isValidFolderName(safeFolderSegment(name))).toBe(true)
  })

  it('keeps valid names unchanged', () => {
    expect(safeFolderSegment('2026_q1.v2-final')).toBe('2026_q1.v2-final')
  })
})

describe('humanizeSize', () => {
  it('writes small sizes in bytes in every language', () => {
    expect(humanizeSize(512)).toBe('512 B')
    expect(humanizeSize(512, 'de')).toBe('512 B')
  })

  it('keeps the point as decimal separator without a language', () => {
    expect(humanizeSize(1572864)).toBe('1.5 MB')
    expect(humanizeSize(1536)).toBe('1.5 KB')
  })

  it('writes the decimal separator of the language', () => {
    expect(humanizeSize(1572864, 'de')).toBe('1,5 MB')
    expect(humanizeSize(1572864, 'en')).toBe('1.5 MB')
    expect(humanizeSize(1536, 'de')).toBe('1,5 KB')
  })

  it('falls back to the point for a tag that is not a language', () => {
    expect(humanizeSize(1572864, 'not a tag')).toBe('1.5 MB')
  })
})
