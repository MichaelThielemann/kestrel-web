import { describe, expect, it } from 'vitest'
import {
  folderAncestors,
  folderSubtreeTotals,
  folderTreeRows,
  humanizeSize,
  isValidFolderName,
  parseMediaTypeFilter,
  safeFolderSegment,
  suggestFolderName,
  typeLabel,
} from './library'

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

  it('trims trailing dots and dashes', () => {
    expect(safeFolderSegment('Fotos-alt-')).toBe('Fotos-alt')
    expect(safeFolderSegment('Fotos alt ')).toBe('Fotos-alt')
    expect(safeFolderSegment('Archiv...')).toBe('Archiv')
    expect(safeFolderSegment('a.b-')).toBe('a.b')
  })

  it('uses the given name for a name that leaves nothing, and "folder" when that is not valid itself', () => {
    expect(safeFolderSegment('日本', 'Ordner')).toBe('Ordner')
    expect(safeFolderSegment('..', 'Ordner')).toBe('Ordner')
    expect(safeFolderSegment('日本', 'Mein Ordner')).toBe('folder')
    expect(safeFolderSegment('日本', '')).toBe('folder')
  })

  it('always gives a valid folder name', () => {
    for (const name of ['Präsentation 2026', '..', '.', '///', '日本語', 'a b', '  '])
      expect(isValidFolderName(safeFolderSegment(name))).toBe(true)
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
  const label = (filename: string, contentType: string) => typeLabel({ filename, contentType }, 'File')
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

  it('shows the extension of the name in capitals, the last one of several', () => {
    expect(label('bericht.docx', DOCX)).toBe('DOCX')
    expect(label('photo.JPG', 'image/jpeg')).toBe('JPG')
    expect(label('archive.tar.gz', 'application/gzip')).toBe('GZ')
  })

  it('names common media types without an extension in the name', () => {
    expect(label('bericht', DOCX)).toBe('DOCX')
    expect(label('tabelle', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('XLSX')
    expect(label('folien', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('PPTX')
    expect(label('alt', 'application/msword')).toBe('DOC')
    expect(label('alt', 'application/vnd.ms-excel')).toBe('XLS')
    expect(label('alt', 'application/vnd.ms-powerpoint')).toBe('PPT')
    expect(label('logo', 'image/svg+xml; charset=utf-8')).toBe('SVG')
    expect(label('foto', 'image/jpeg')).toBe('JPG')
    expect(label('protokoll', 'application/pdf')).toBe('PDF')
  })

  it('uses a short plain subtype as it is', () => {
    expect(label('x', 'application/rtf')).toBe('RTF')
    expect(label('x', 'font/woff2')).toBe('WOFF2')
  })

  it('shows the fallback word for a type that has no short name, never the media type', () => {
    expect(label('daten', 'application/octet-stream')).toBe('File')
    expect(label('daten', 'application/vnd.example.private-format')).toBe('File')
    expect(label('daten', 'application/x-custom')).toBe('File')
    expect(label('daten', 'binary')).toBe('File')
    expect(label('daten', '')).toBe('File')
  })

  it('falls back from an empty extension or a leading dot', () => {
    expect(label('bericht.', 'application/pdf')).toBe('PDF')
    expect(label('.htaccess', 'text/plain')).toBe('TXT')
  })

  it('falls back when what follows the last dot is no extension', () => {
    expect(label('Bericht Version 2. Entwurf', 'application/pdf')).toBe('PDF')
    expect(label('x.extensionlong', 'image/png')).toBe('PNG')
    expect(label('x.extensionlong', 'application/octet-stream')).toBe('File')
  })
})

describe('folder tree', () => {
  const counts = new Map([
    ['a', 1],
    ['a/b', 2],
    ['a/b/c', 4],
    ['a/d', 0],
    ['z', 8],
  ])

  it('lists the ancestors of a folder, top-most first, without the folder itself', () => {
    expect(folderAncestors('a/b/c')).toEqual(['a', 'a/b'])
    expect(folderAncestors('a')).toEqual([])
    expect(folderAncestors('')).toEqual([])
  })

  it('sums the files of every folder with those below it', () => {
    expect(Object.fromEntries(folderSubtreeTotals(counts))).toEqual({ a: 7, 'a/b': 6, 'a/b/c': 4, 'a/d': 0, z: 8 })
  })

  it('counts a folder that is missing but lies on the way to another as empty', () => {
    const totals = folderSubtreeTotals(new Map([['x/y', 3]]))
    expect(totals.get('x')).toBe(3)
    expect(totals.get('x/y')).toBe(3)
  })

  it('shows the top level only until a folder is opened, and the subfolders of an open one in name order', () => {
    expect(folderTreeRows(counts, new Set()).map((r) => [r.path, r.depth, r.total, r.hasChildren, r.expanded])).toEqual(
      [
        ['a', 0, 7, true, false],
        ['z', 0, 8, false, false],
      ],
    )
    const open = folderTreeRows(counts, new Set(['a', 'a/b']))
    expect(open.map((r) => r.path)).toEqual(['a', 'a/b', 'a/b/c', 'a/d', 'z'])
    expect(open.map((r) => r.depth)).toEqual([0, 1, 2, 1, 0])
    expect(open.find((r) => r.path === 'a/d')).toMatchObject({
      position: 2,
      siblings: 2,
      hasChildren: false,
      name: 'd',
    })
  })

  it('does not open a folder without subfolders', () => {
    expect(folderTreeRows(counts, new Set(['z'])).find((r) => r.path === 'z')?.expanded).toBe(false)
  })
})
