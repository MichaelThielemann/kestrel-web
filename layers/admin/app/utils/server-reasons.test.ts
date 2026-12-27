import { describe, expect, it } from 'vitest'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { catalogEntry } from '../i18n/__fixtures__/catalog-translate'
import { serverReasonKeys, type ReasonArea } from './server-reasons'

const AREAS: ReasonArea[] = [
  'authn',
  'authz',
  'content',
  'storage',
  'revisions',
  'site',
  'workflow',
  'bulk',
  'bulkEntry',
  'bulkStop',
  'markup',
  'svg',
]

const entries = (catalog: Readonly<Record<string, string>>): [string, string][] =>
  Object.entries(catalog).filter(([key]) => key.startsWith('reason.'))

describe('the wording of a reason the server names', () => {
  it.each(AREAS)('falls back for a reason of %s this admin does not know, naming it', (area) => {
    expect(serverReasonKeys(area, 'not-a-reason')).toEqual({ cause: 'reason.unrecognised' })
    for (const catalog of [de, en]) expect(catalog['reason.unrecognised']).toContain('{reason}')
  })

  it('does not take a member of Object for a reason', () => {
    expect(serverReasonKeys('site', 'constructor')).toEqual({ cause: 'reason.unrecognised' })
  })

  it('gives each code a sentence of its own', () => {
    for (const catalog of [de, en]) {
      const causes = entries(catalog)
        .filter(([key]) => !key.endsWith('.fix') && !key.endsWith('.adminFix'))
        .map(([, text]) => text)
      expect(causes.length).toBeGreaterThan(0)
      expect(causes.filter((text, index) => causes.indexOf(text) !== index)).toEqual([])
    }
  })

  it('keeps the data of a failed read or write apart from damaged storage', () => {
    expect(Object.fromEntries(entries(de))['reason.storage.storage-io-failed']).toContain(
      'die gespeicherten Daten können unversehrt sein',
    )
    expect(Object.fromEntries(entries(en))['reason.storage.storage-io-failed']).toContain(
      'the stored data may be intact',
    )
  })

  it('advises no restore for any storage fault', () => {
    const storage = [...entries(de), ...entries(en)].filter(([key]) => key.startsWith('reason.storage.'))

    expect(storage.length).toBeGreaterThan(0)
    expect(storage.filter(([, text]) => /backup|restore|sicherung|wiederherstell/i.test(text))).toEqual([])
  })
})

describe('the reasons of the replication', () => {
  it.each(['wal-index-missing', 'wal-index-invalid', 'restored-image-damaged'])(
    'has a cause and the fix of an administrator for %s',
    (reason) => {
      expect(serverReasonKeys('replication', reason)).toEqual({
        cause: `reason.replication.${reason}`,
        adminFix: `reason.replication.${reason}.adminFix`,
      })
    },
  )
})

describe('a required field that would be empty in live content', () => {
  it.each(['en', 'de'] as const)(
    'claims nothing about what was saved, since applying and restoring answer it too (%s)',
    (lang) => {
      expect(catalogEntry(lang, 'reason.content.incomplete')).not.toMatch(/saved|gespeichert/i)
    },
  )
})
