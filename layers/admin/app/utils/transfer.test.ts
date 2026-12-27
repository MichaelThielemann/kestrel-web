import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { translate } from '../i18n/translate'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import {
  listsRefusedEntries,
  isExpectedRefusal,
  isTransferProblem,
  memberArea,
  overwriteCountKey,
  countsUnder,
  plannedOut,
  replacesUnder,
  summaryAreas,
  summaryTotal,
  transferAreaLabel,
  transferEntryReason,
  transferRefusalText,
  transferServerText,
  transferFailureText,
  transferRequestText,
  exportRefusalFix,
} from './transfer'
import { boundaryCast } from '#kestrel/cast'
import type { TransferReportItem } from '../types/api'

const t = (key: string, params?: Record<string, unknown>) => translate(en, en, key, params)
const pages: Pick<AdminCollection, 'name' | 'label'> = {
  name: 'pages',
  label: { plural: { en: 'Pages', de: 'Seiten' } },
}

function item(changes: Partial<TransferReportItem>): TransferReportItem {
  return {
    entry: 1,
    area: 'content',
    collection: 'pages',
    locale: 'en',
    label: 'About',
    check: 'new',
    outcome: 'created',
    reason: null,
    failure: null,
    notes: [],
    problems: {},
    attempts: 1,
    passes: ['check', 'import'],
    sourceId: null,
    targetId: null,
    overwrite: null,
    ...changes,
  }
}

describe('the step of a transfer failure', () => {
  const de = catalogTranslate('de')

  it('keeps the busy service apart from what to do', () => {
    const entry = item({
      area: 'media',
      collection: null,
      check: null,
      outcome: 'failed',
      failure: { code: 'TRANSIENT', message: 'x', step: 'transfer.item' },
    })
    expect(transferEntryReason(entry, de, 'Medien')).toEqual({
      message: 'Der Dienst ist vorübergehend nicht verfügbar.',
      fix: 'Die fehlgeschlagenen Einträge erneut versuchen.',
    })
  })

  it('says to upload a damaged file again', () => {
    expect(transferFailureText({ reason: 'checksum' }, de, (area) => area, 'import')).toEqual({
      message: 'Die Datei wurde unterwegs beschädigt.',
      fix: 'Die Datei erneut hochladen.',
    })
  })
})

describe('transfer texts', () => {
  it('names a collection by its plural label and the other areas by their own word', () => {
    expect(transferAreaLabel('content.pages', [pages], t, 'de')).toBe('Seiten')
    expect(transferAreaLabel('content.news', [], t, 'en')).toBe('News')
    expect(transferAreaLabel('media', [], t, 'en')).toBe(en['transfer.area.media'])
  })

  it('reads the area of a file member', () => {
    expect(memberArea('content/pages.jsonl')).toBe('content.pages')
    expect(memberArea('media.jsonl')).toBe('media')
    expect(memberArea('users.jsonl')).toBe('users')
  })

  it('says why an export stopped with the area it could not read, never the server message', () => {
    const refusal = {
      reason: 'forbidden',
      message: 'reading content/pages.jsonl failed at authz.require:pages.manage: FORBIDDEN',
      member: 'content/pages.jsonl',
    }
    const text = transferRefusalText(refusal, t, (area) => transferAreaLabel(area, [pages], t, 'en'), 'export')
    expect(text).toBe('Your account may not read “Pages”, so the export stopped. No file was written.')
    expect(
      transferFailureText(
        { ...refusal, reason: 'withheld-fields' },
        t,
        (area) => transferAreaLabel(area, [pages], t, 'en'),
        'export',
      ),
    ).toEqual({
      message: 'This account does not see every field of “Pages”, so the export stopped. No file was written.',
      fix: en['transfer.refused.withheld-fields.fix'],
    })
    expect(transferRefusalText({ reason: 'something-new' }, t, (area) => area, 'export')).toBe(
      en['transfer.refused.other'],
    )
  })

  it('translates a skipped, refused or failed entry without codes', () => {
    expect(transferEntryReason(item({ outcome: 'skipped', reason: 'hidden-blocks' }), t, 'Pages')).toBe(
      en['transfer.reason.hidden-blocks'],
    )
    expect(
      transferEntryReason(
        item({ outcome: 'failed', failure: { code: 'FORBIDDEN', reason: 'permission' } }),
        t,
        'Pages',
      ),
    ).toBe('Your account may not change “Pages”.')
    expect(transferEntryReason(item({ outcome: 'failed', failure: { code: 'SOMETHING' } }), t, 'Pages')).toBe(
      en['transfer.failure.OTHER'],
    )
    expect(
      transferEntryReason(
        item({
          outcome: null,
          check: 'invalid',
          reason: 'check-failed',
          failure: {
            code: 'VALIDATION',
            fields: [{ field: 'title', message: 'must NOT have more than 10 characters' }],
          },
        }),
        t,
        'Blog',
      ),
    ).toBe('Its content does not meet the rules of this site: Title: Must be at most 10 characters.')
    expect(
      transferEntryReason(
        item({
          outcome: null,
          check: 'invalid',
          reason: 'check-failed',
          failure: {
            code: 'VALIDATION',
            fields: [{ field: 'title', message: 'must NOT have more than 10 characters' }],
          },
        }),
        t,
        'Blog',
        (field) => (field === 'title' ? 'Headline' : undefined),
      ),
    ).toBe('Its content does not meet the rules of this site: Headline: Must be at most 10 characters.')
    expect(
      transferEntryReason(
        item({
          outcome: null,
          check: 'invalid',
          reason: 'check-failed',
          failure: {
            code: 'VALIDATION',
            fields: [{ field: 'mood', message: 'must be equal to one of the allowed values' }],
          },
        }),
        t,
        'Blog',
      ),
    ).toBe('Its content does not meet the rules of this site: Mood: The chosen value is not one of the options.')
    expect(
      transferEntryReason(item({ outcome: 'failed', failure: { code: 'VALIDATION', fields: 'nope' } }), t, 'Blog'),
    ).toBe(en['transfer.failure.VALIDATION'])
    expect(
      transferEntryReason(
        item({
          outcome: null,
          check: 'invalid',
          reason: 'check-failed',
          failure: { code: 'VALIDATION', reason: 'markup-too-deep' },
        }),
        t,
        'Blog',
      ),
    ).toEqual({
      message: `${en['transfer.failure.VALIDATION']} ${en['reason.markup.markup-too-deep']}`,
      fix: en['transfer.unreadFix.markup-too-deep'],
    })
    expect(transferEntryReason(item({ outcome: null, check: 'invalid', reason: 'missing-target' }), t, 'Pages')).toBe(
      en['transfer.reason.missing-target'],
    )
    expect(transferEntryReason(item({ outcome: 'failed', reason: 'whatever' }), t, 'Pages')).toBe(
      en['transfer.reason.other'],
    )
    expect(
      transferEntryReason(item({ outcome: null, check: 'changed', reason: 'whatever' }), t, 'Pages', undefined, true),
    ).toBe(en['transfer.reason.replacing'])
  })

  const refusedLanguages = (reason: string, ...locales: string[]) => ({
    code: 'VALIDATION',
    reason,
    fields: locales.map((locale) => ({
      field: 'slug',
      message: `publishing in "${locale}" needs its fields`,
      reason: 'translationIncomplete',
      locale,
    })),
  })

  it.each([
    [
      'incomplete',
      ['en'],
      en['languageRefusal.incomplete'].replace('{locales}', 'EN'),
      en['languageRefusal.incomplete.fix'].replace('{locales}', 'EN'),
    ],
    [
      'translationFieldsEmpty',
      ['en', 'fr'],
      en['languageRefusal.translationFieldsEmpty'].replace('{locales}', 'EN, FR'),
      en['languageRefusal.translationFieldsEmpty.fix'].replace('{locales}', 'EN, FR'),
    ],
  ])(
    'names every language that keeps an entry from going online, and what to do (%s)',
    (reason, locales, cause, fix) => {
      const refused = item({ outcome: 'failed', reason: 'differs', failure: refusedLanguages(reason, ...locales) })
      expect(transferEntryReason(refused, t, 'Pages')).toEqual({
        message: `${en['transfer.failure.VALIDATION']} ${cause}`,
        fix,
      })
      expect(transferServerText(refused)).toBe('')
    },
  )

  const checkVerdicts = [
    ['changed', 'differs'],
    ['conflict', 'username'],
    ['conflict', 'unique'],
    ['conflict', 'exists'],
    ['conflict', 'location'],
    ['conflict', 'path'],
    ['conflict', 'path-duplicate'],
    ['unchanged', 'same-file'],
    ['invalid', 'no-route'],
    ['invalid', 'references-not-rewritten'],
    ['invalid', 'missing-target'],
    ['invalid', 'required-cycle'],
    ['invalid', 'no-outcome'],
    ['invalid', 'check-failed'],
    ['invalid', 'attempts'],
  ] as const

  it.each(checkVerdicts)(
    'has its own words before the import for a %s entry with reason %s, none of them a failed import',
    (check, reason) => {
      const text = transferEntryReason(item({ outcome: null, check, reason }), t, 'Pages')
      expect(text).not.toBe(en['transfer.reason.other'])
      expect(text).not.toBe(en['transfer.reason.unknownCheck'])
      expect(text).not.toContain('transfer.')
    },
  )

  it.each([null, 'skipped'] as const)(
    'says of an unknown reason only that it is unknown while nothing has failed (outcome %s)',
    (outcome) => {
      expect(transferEntryReason(item({ outcome, check: 'conflict', reason: 'something-new' }), t, 'Pages')).toBe(
        en['transfer.reason.unknownCheck'],
      )
      expect(transferEntryReason(item({ outcome, check: 'new' }), t, 'Pages')).toBe(en['transfer.reason.unknownCheck'])
    },
  )

  it('lists entries that need attention and leaves written and unchanged ones out', () => {
    expect(isTransferProblem(item({}))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'unchanged' }))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'skipped', reason: 'changed' }))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'failed' }))).toBe(true)
    expect(isTransferProblem(item({ outcome: 'cancelled', reason: 'no-outcome' }))).toBe(true)
    expect(isTransferProblem(item({ outcome: null, check: 'conflict' }))).toBe(true)
    expect(
      isTransferProblem(
        item({ notes: [{ document: 'about', reason: 'state-not-kept', value: 'published', written: 'draft' }] }),
      ),
    ).toBe(true)
  })

  it('counts a dead link or a gap after the import only where the entry was written or left out for it', () => {
    const broken = { broken: [{ field: 'related', id: 'gone', target: 'pages', via: 'field' as const }] }
    const incomplete = { incomplete: { action: 'skip' as const, total: 1, gaps: [{ paths: ['/title'], total: 1 }] } }
    expect(isTransferProblem(item({ outcome: 'unchanged', problems: broken }))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'skipped', reason: 'changed', problems: incomplete }))).toBe(false)
    expect(isTransferProblem(item({ outcome: 'created', problems: broken }))).toBe(true)
    expect(isTransferProblem(item({ outcome: 'updated', problems: incomplete }))).toBe(true)
    expect(isTransferProblem(item({ outcome: 'skipped', reason: 'incomplete', problems: incomplete }))).toBe(true)
    expect(isTransferProblem(item({ outcome: null, problems: incomplete }))).toBe(true)
  })
})

describe('transfer counts', () => {
  const summary = {
    'content.pages': { new: 2, changed: 1 },
    media: { new: 3 },
    'content.blog': { conflict: 1 },
    users: { invalid: 1 },
  }

  it('orders the areas content first, then media and users', () => {
    expect(summaryAreas(summary)).toEqual(['content.blog', 'content.pages', 'media', 'users'])
  })

  it('sums statuses over every area', () => {
    expect(summaryTotal(summary, 'changed', 'conflict')).toBe(2)
    expect(summaryTotal(null, 'new')).toBe(0)
  })
})

describe('transfer replacements', () => {
  const neither = { includeBroken: false, removeHiddenBlocks: false, removeUndeclared: false }

  it('follows what the check says an overwrite does with the entry, never the verdict alone', () => {
    expect(
      replacesUnder(item({ check: 'changed', overwrite: { action: 'replace', reason: null, requires: [] } }), neither),
    ).toBe(true)
    expect(
      replacesUnder(
        item({ check: 'changed', overwrite: { action: 'skip', reason: 'no-route', requires: [] } }),
        neither,
      ),
    ).toBe(false)
    expect(
      replacesUnder(item({ check: 'new', overwrite: { action: 'write', reason: null, requires: [] } }), neither),
    ).toBe(false)
    expect(replacesUnder(item({ check: 'changed', overwrite: null }), neither)).toBe(false)
  })

  it('replaces only when the editor turned on every option the check names', () => {
    const both = item({
      check: 'changed',
      overwrite: { action: 'replace', reason: null, requires: ['includeBroken', 'removeHiddenBlocks'] },
    })
    expect(replacesUnder(both, neither)).toBe(false)
    expect(replacesUnder(both, { includeBroken: true, removeHiddenBlocks: false, removeUndeclared: false })).toBe(false)
    expect(replacesUnder(both, { includeBroken: true, removeHiddenBlocks: true, removeUndeclared: false })).toBe(true)
  })

  it('picks the count of the options the editor chose', () => {
    expect(overwriteCountKey(neither)).toBe('neither')
    expect(overwriteCountKey({ includeBroken: true, removeHiddenBlocks: false, removeUndeclared: false })).toBe(
      'includeBroken',
    )
    expect(overwriteCountKey({ includeBroken: false, removeHiddenBlocks: true, removeUndeclared: false })).toBe(
      'removeHiddenBlocks',
    )
    expect(overwriteCountKey({ includeBroken: true, removeHiddenBlocks: true, removeUndeclared: false })).toBe('both')
  })
})

describe('entries that would lose content the site no longer declares', () => {
  const off = {
    conflictMode: 'overwrite' as const,
    includeBroken: false,
    removeHiddenBlocks: false,
    removeUndeclared: false,
  }
  const entry = item({
    check: 'changed',
    overwrite: { action: 'replace', reason: null, requires: ['removeUndeclared'] },
    problems: { undeclared: { places: [], total: 2, unhidden: 0 } },
  })

  it('replaces them only with the option for it, and names their own reason otherwise', () => {
    expect(replacesUnder(entry, off)).toBe(false)
    expect(replacesUnder(entry, { ...off, removeUndeclared: true })).toBe(true)
    expect(plannedOut(entry, off)).toBeNull()
  })

  it('takes the counts of the job that fit the option', () => {
    const counts = { overwrite: { total: 1 }, incomplete: null }
    const job = {
      overwrite: { total: 0 },
      incomplete: null,
      undeclared: { entries: 1, parts: 2, unhidden: 0, ...counts },
    }
    expect(countsUnder(job, off)).toBe(job)
    expect(countsUnder(job, { ...off, removeUndeclared: true })).toBe(job.undeclared)
    expect(countsUnder(job, { ...off, conflictMode: 'skip', removeUndeclared: true })).toBe(job.undeclared)
  })
})

describe('entries whose file holds content the site does not declare', () => {
  const problems = { undeclaredInFile: { places: [], total: 2, unhidden: 0 } }

  it('lists them at the check, after they were left out and after they were imported without it', () => {
    expect(isTransferProblem(item({ check: 'new', outcome: null, problems }))).toBe(true)
    expect(isTransferProblem(item({ check: 'new', outcome: 'created', problems }))).toBe(true)
    expect(isTransferProblem(item({ check: 'new', outcome: 'created', problems: {} }))).toBe(false)
  })

  it('has a sentence of its own for leaving such an entry out', () => {
    const said = transferEntryReason(
      item({ outcome: 'skipped', reason: 'undeclared-in-file', problems }),
      catalogTranslate(),
      '',
    )
    expect(said).toBe(en['transfer.reason.undeclared-in-file'])
  })
})

describe('isExpectedRefusal', () => {
  it('tells a refusal the editor can act on from a failure of the server', () => {
    for (const reason of ['archive', 'format', 'checksum', 'limit', 'duplicate-id', 'forbidden'])
      expect(isExpectedRefusal({ reason })).toBe(true)
    for (const reason of ['read', 'expired', 'something-new']) expect(isExpectedRefusal({ reason })).toBe(false)
  })
})

describe('a transfer stopped by time or by a limit', () => {
  it('speaks of the export where one ran out of time, and of no upload', () => {
    expect(transferRefusalText({ reason: 'expired' }, t, (area) => area, 'export')).toMatch(/export/i)
    expect(transferRefusalText({ reason: 'expired' }, t, (area) => area, 'export')).not.toMatch(/upload/i)
    expect(transferRefusalText({ reason: 'expired' }, t, (area) => area, 'import')).toBe(en['transfer.refused.other'])
  })

  it('does not claim what a limit is about', () => {
    expect(transferRefusalText({ reason: 'limit' }, t, (area) => area, 'export')).toBe(
      'The file exceeds a limit of this website, such as its size or the number of entries.',
    )
    for (const kind of ['import', 'export'] as const)
      expect(transferRequestText('limit', t, (area) => area, kind).fix).toBe(en['transfer.refused.limit.fix'])
  })
})

describe('transferRefusalText on an import', () => {
  it('reads a reason only an export gives as unknown instead of speaking of an export', () => {
    expect(transferRefusalText({ reason: 'read' }, t, (area) => area, 'import')).toBe(en['transfer.refused.other'])
    expect(transferRefusalText({ reason: 'checksum' }, t, (area) => area, 'import')).toBe(
      en['transfer.refused.checksum'],
    )
  })
})

describe('an import whose prepared files are gone', () => {
  it('says so, that nothing was written, and what to do', () => {
    const failure = {
      reason: 'file-missing',
      message: 'the staged files of 2 of 3 media items are missing from the blobstore, so nothing was imported',
    }

    expect(transferFailureText(failure, t, (area) => area, 'import')).toEqual({
      message: 'A prepared media file is missing from the file storage. Nothing was written.',
      fix: 'Upload the file again.',
    })
    expect(isExpectedRefusal(failure)).toBe(true)
  })

  it('does not say of a request or of one entry that nothing was written', () => {
    const entry = item({
      area: 'media',
      collection: null,
      check: null,
      outcome: 'failed',
      failure: { code: 'TRANSIENT', message: 'x', step: 'transfer.item', reason: 'file-missing' },
    })

    expect(transferRequestText('file-missing', t, (area) => area, 'import').message).toBe(
      en['reason.transfer.file-missing'],
    )
    expect(JSON.stringify(transferEntryReason(entry, t, 'Media'))).not.toContain('Nothing was written')
  })
})

describe('exportRefusalFix', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params?.area ? `${key}:${String(params.area)}` : key)
  const area = (name: string) => `[${name}]`

  it('says what to do about a forbidden and an expired export and nothing about the others', () => {
    expect(exportRefusalFix({ reason: 'forbidden' }, t, area)).toBe('transfer.refused.forbidden.fix')
    expect(exportRefusalFix({ reason: 'expired' }, t, area)).toBe('transfer.refused.expired.fix')
    expect(exportRefusalFix({ reason: 'read' }, t, area)).toBeUndefined()
  })
})

describe('transferRefusalText for a reason that carries the area', () => {
  it.each(['model', 'route', 'plan', 'attempts', 'not-a-reference'])(
    'has a sentence naming the area for %s',
    (reason) => {
      const said = transferRefusalText({ reason, member: 'content/pages.jsonl' }, t, () => 'Pages', 'export')

      expect(said).not.toBe(`transfer.refused.${reason}.area`)
      expect(said).toContain('Pages')
    },
  )
})

describe('a refusal that names more than its reason', () => {
  const area = () => 'Pages'

  it.each([
    'maxArchiveBytes',
    'maxImportEntries',
    'maxParts',
    'maxEntryBytes',
    'maxJsonBytes',
    'maxEntries',
    'maxUncompressedBytes',
  ])('says which limit %s is, without its setting name', (limit) => {
    const said = transferFailureText({ reason: 'limit', limit }, t, area, 'import')

    expect(said.message).toBe(t(`transfer.limit.${limit}`))
    expect(`${said.message} ${said.fix}`).not.toContain(limit)
    expect(said.fix).toBeDefined()
  })

  it('adds why an area could not be read, where the server names it', () => {
    const said = transferFailureText(
      { reason: 'read', member: 'content/pages.jsonl', cause: 'storage-unreachable' },
      t,
      area,
      'export',
    )

    expect(said.message).toContain('Pages')
    expect(said.message).toContain(en['reason.storage.storage-unreachable'])
  })

  it('says when an export that ran out of time last got further', () => {
    const said = transferFailureText({ reason: 'expired', progressAt: 5 }, t, area, 'export', (ms) => `<${ms}>`)

    expect(said.message).toContain('<5>')
  })

  it('says that a job was cancelled where a request finds it in that phase', () => {
    expect(transferRequestText('phase', t, area, 'import', { phase: 'cancelled' }).message).toBe(
      en['transfer.phase.cancelled'],
    )
    expect(transferRequestText('phase', t, area, 'import', { phase: 'checked' }).message).toBe(
      en['reason.transfer.phase'],
    )
  })

  it('says of an entry that its unique values lead to different stored ones', () => {
    const item = boundaryCast<TransferReportItem>(
      { outcome: null, check: 'conflict', reason: null, failure: null, notes: [], problems: { matches: ['a', 'b'] } },
      'json',
    )

    expect(transferEntryReason(item, t, 'Pages')).toBe(t('transfer.reason.matches', { n: 2 }))
    expect(transferEntryReason(item, t, 'Pages')).not.toContain('a, b')
  })

  it.each(['model', 'plan', 'not-a-reference'])('counts %s as something the editor can act on', (reason) => {
    expect(isExpectedRefusal({ reason })).toBe(true)
  })
})

describe('transferEntryReason for a run that ended without a result', () => {
  const t = (key: string) => key
  const lost = (reason: string) =>
    item({ outcome: 'failed', passes: ['check', 'import'], failure: { code: 'TRANSIENT', reason } })

  it('says that only the links are uncertain when the run that completes them was lost', () => {
    expect(transferEntryReason(lost('links-no-outcome'), t, 'Pages')).toBe('transfer.reason.links-no-outcome')
  })

  it('says that the entry may be written when an import was lost, also after an earlier try', () => {
    expect(transferEntryReason(lost('no-outcome'), t, 'Pages')).toBe('transfer.reason.no-outcome')
  })
})

describe('an export that stops', () => {
  const de = catalogTranslate('de')
  const lost = {
    code: 'VALIDATION',
    reason: 'media-file-missing',
    message: 'file: logo.png is missing in the store',
    fields: [{ field: 'file', message: 'logo.png is missing in the store', reason: 'media-file-missing' }],
  }
  const entry = (failure: TransferReportItem['failure']) =>
    item({ area: 'media', collection: null, check: null, outcome: 'failed', passes: [], failure })

  it('because entries kept changing says in which area, that nothing was written and when to start again', () => {
    expect(
      transferFailureText({ reason: 'kept-changing', member: 'content/pages.jsonl' }, de, () => 'Seiten', 'export'),
    ).toEqual({
      message:
        'Der Export wurde abgebrochen, weil sich die Einträge in „Seiten“ während des Lesens immer wieder geändert haben. Es wurde keine Datei erstellt.',
      fix: 'Den Export erneut starten, wenn weniger gespeichert und gelöscht wird.',
    })
    expect(isExpectedRefusal({ reason: 'kept-changing' })).toBe(true)
  })

  it('because media files are missing says what to do and lists the items', () => {
    expect(
      transferFailureText({ reason: 'media-file-missing', member: 'media.jsonl' }, de, () => 'Medien', 'export'),
    ).toEqual({
      message:
        'Der Export wurde abgebrochen, weil im Bereich „Medien“ Dateien im Dateispeicher fehlen. Es wurde keine Datei erstellt.',
      fix: 'Bei jedem aufgeführten Eintrag die Datei ersetzen oder den Eintrag löschen und den Export erneut starten.',
    })
    expect(listsRefusedEntries('media-file-missing')).toBe(true)
    expect(isExpectedRefusal({ reason: 'media-file-missing' })).toBe(true)
  })

  it('words the line of a media item whose file is missing, without the server text', () => {
    expect(transferEntryReason(entry(lost), de, 'Medien')).toEqual({
      message: 'Die Datei dieses Eintrags fehlt im Dateispeicher.',
      fix: 'Die Datei ersetzen oder den Eintrag löschen und den Export erneut starten.',
    })
  })

  it('words a missing file beside another problem of the same item', () => {
    const both = {
      ...lost,
      reason: 'invalid-entry',
      fields: [...lost.fields, { field: 'alt', message: 'must be string' }],
    }
    const said = JSON.stringify(transferEntryReason(entry(both), de, 'Medien'))
    expect(said).toContain('Die Datei dieses Eintrags fehlt im Dateispeicher.')
    expect(said).not.toContain('is missing in the store')
    expect(transferServerText(entry(both))).not.toContain('is missing in the store')
  })
})
