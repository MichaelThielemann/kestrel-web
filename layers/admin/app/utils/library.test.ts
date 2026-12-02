import { describe, expect, it } from 'vitest'
import { humanizeSize, isValidFolderName, parseMediaTypeFilter, safeFolderSegment, suggestFolderName, typeLabel } from './library'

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

describe('typeLabel', () => {
  const label = (filename: string, contentType: string) => typeLabel({ filename, contentType })

  it('shows the extension of the name in capitals, the last one of several', () => {
    expect(label('bericht.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('DOCX')
    expect(label('photo.JPG', 'image/jpeg')).toBe('JPG')
    expect(label('archive.tar.gz', 'application/gzip')).toBe('GZ')
  })

  it('falls back to the subtype of the media type when the name has no dot', () => {
    expect(label('protokoll', 'application/pdf')).toBe('PDF')
    expect(label('logo', 'image/svg+xml; charset=utf-8')).toBe('SVG+XML')
  })

  it('falls back when the extension is empty or the only dot leads the name', () => {
    expect(label('bericht.', 'application/pdf')).toBe('PDF')
    expect(label('.htaccess', 'text/plain')).toBe('PLAIN')
  })

  it('falls back when what follows the last dot is no extension', () => {
    expect(label('Bericht Version 2. Entwurf', 'application/pdf')).toBe('PDF')
    expect(label('x.extensionlong', 'image/png')).toBe('PNG')
  })

  it('uses a media type without a slash as it is', () => {
    expect(label('noext', 'binary')).toBe('BINARY')
  })
})
