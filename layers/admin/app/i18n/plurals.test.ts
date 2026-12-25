import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'
import { interpolate } from './translate'

const PLURAL_BASES = [
  'refs.dashAlert',
  'media.conflicts.desc',
  'media.conflictItems',
  'media.deleted',
  'media.deletedFolders',
  'media.deletedItems',
  'users.unknownRoles',
  'images.orphanedSizes',
  'images.variantFiles',
  'images.variantCount',
  'images.mediaCount',
  'images.pruneConfirm',
  'images.registryMissing',
  'images.registryConflict',
  'images.failedCount',
  'migrations.applyDone',
  'migrations.confirmApply',
  'events.retriedAll',
  'list.result',
  'list.searchResult',
  'list.quarantined',
  'editor.blocksHaveProblems',
]

const BRACKET_PLURAL = /[A-Za-zÄÖÜäöüß]\((?:n|en|e|se|r|s|ien|es)\)(?![\w-])/

describe('plural forms of the admin texts', () => {
  it.each(PLURAL_BASES)('%s has a singular and a plural form in both languages', (base) => {
    const catalogs: Record<string, string>[] = [de, en]
    for (const catalog of catalogs) {
      expect(catalog[`${base}_one`], `${base}_one`).toBeTypeOf('string')
      expect(catalog[`${base}_other`], `${base}_other`).toBeTypeOf('string')
    }
  })

  it('keeps no count out of the catalogs with a bracketed ending such as file(s)', () => {
    const offenders = [...Object.entries(de), ...Object.entries(en)]
      .filter(([, text]) => BRACKET_PLURAL.test(text.replace(/\{[^}]*\}/g, '')) && !/\bhttps?\(s\)|http\(s\)/.test(text))
      .map(([key]) => key)
    expect(offenders).toEqual([])
  })

  it('writes the singular without a number word in German and English alike', () => {
    expect(interpolate(de['media.deleted_one'], { n: 1 })).toBe('1 Datei gelöscht.')
    expect(interpolate(de['media.deleted_other'], { n: 3 })).toBe('3 Dateien gelöscht.')
    expect(interpolate(en['media.deleted_one'], { n: 1 })).toBe('1 file deleted.')
    expect(interpolate(en['events.retriedAll_other'], { count: 3 })).toBe('3 events retried.')
    expect(interpolate(de['images.pruneConfirm_one'], { variants: 4 })).toBe('Die verwaiste Größe und ihre Variantendateien werden entfernt. Variantendateien insgesamt:\u00a04.')
  })
})
