import { describe, expect, it } from 'vitest'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { EachItemResult } from '../actions/types'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import { deleteFailure, deleteReason, fileReason, worksOnFiles } from './bulk-files'
import { bulkJobText, verbOf } from './bulk-jobs'
import type { BulkVerb } from './bulk-outcome'

const t = (key: string, params?: Record<string, unknown>) =>
  interpolate((de as Record<string, string>)[key] ?? key, params)
const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'move',
  collection: 'media',
  body: { folder: 'reisen' },
  query: {},
  total: 25,
  done: 10,
  failed: 0,
  open: 15,
  retryable: 0,
  state: 'running',
  ...over,
})
const item = (over: Partial<EachItemResult<unknown>> = {}): EachItemResult<unknown> => ({
  id: 'a',
  ok: false,
  status: 409,
  code: 'CONFLICT',
  message: 'media/default: raw text',
  retryable: false,
  reached: true,
  ...over,
})
const move: BulkVerb = { kind: 'move', folder: 'reisen' }
const purge: BulkVerb = { kind: 'purge' }

describe('a job that works on files', () => {
  it('is told from one on entries by its collection', () => {
    expect(worksOnFiles(job())).toBe(true)
    expect(worksOnFiles(job({ collection: 'pages' }))).toBe(false)
  })

  it('is named by what it does and where the files go', () => {
    expect(verbOf(job(), undefined, t, 'de')).toEqual(move)
    expect(verbOf(job({ body: {} }), undefined, t, 'de')).toEqual({ kind: 'move', folder: '' })
    expect(verbOf(job({ action: 'delete', body: {} }), undefined, t, 'de')).toEqual(purge)
    expect(verbOf(job({ action: 'rename' }), undefined, t, 'de')).toEqual({ kind: 'step', label: 'Sammelaktion' })
  })

  it('says in its line which files go where', () => {
    expect(bulkJobText(t, job(), move).text.message).toBe(
      'Dateien nach „reisen“ verschieben: 10 von 25. Sie können den Tab schließen.',
    )
    expect(bulkJobText(t, job({ state: 'cancelling' }), move).text.message).toBe(
      'Dateien nach „reisen“ verschieben wird abgebrochen: 10 von 25. Was gerade läuft, endet noch.',
    )
    expect(bulkJobText(t, job({ action: 'delete', state: 'finished', done: 24, failed: 1, open: 0 }), purge)).toEqual({
      tone: 'warning',
      text: { message: '24 Dateien endgültig gelöscht, 1 mit Fehlern.' },
    })
  })
})

describe('why a file of a job failed', () => {
  it.each<[string, BulkVerb, Partial<EachItemResult<unknown>>, string, string | undefined]>([
    [
      'a taken name',
      move,
      { step: 'media.move', details: { reason: 'name-taken' } },
      de['reason.media.name-taken'],
      de['reason.media.name-taken.fix'],
    ],
    [
      'a change since it was listed',
      move,
      { step: 'media.move', details: { reason: 'stale' } },
      de['bulkJob.files.stale'],
      de['bulkJob.files.stale.fix'],
    ],
    [
      'a file that left the library',
      move,
      { status: 404, code: 'NOT_FOUND' },
      de['bulkJob.files.gone'],
      de['bulkJob.files.gone.fix'],
    ],
    [
      'a file deleted for good before',
      purge,
      { status: 404, code: 'NOT_FOUND' },
      de['bulkJob.files.purgedBefore'],
      undefined,
    ],
    [
      'a file that left the trash',
      purge,
      { step: 'media.purge', details: { reason: 'not-trashed' } },
      de['reason.media.not-trashed'],
      de['reason.media.not-trashed.fix'],
    ],
    [
      'a file still in use',
      purge,
      { details: { referrers: [{ type: 'pages', id: 'p1', fields: ['body'] }] } },
      de['bulkJob.files.used'],
      de['bulkJob.files.used.fix'],
    ],
    [
      'a step after the change',
      move,
      { status: 500, code: 'INTERNAL', written: true, runId: 'r1', step: 'delivery.mark' },
      de['bulkJob.files.written'],
      de['bulkJob.files.written.fix'],
    ],
    [
      'a run lost after the change',
      purge,
      { status: 503, code: 'TRANSIENT', written: true, details: { reason: 'written-before-lost-outcome' } },
      de['bulkJob.files.written'],
      de['bulkJob.files.written.fix'],
    ],
    ['a missing right', move, { status: 403, code: 'FORBIDDEN' }, de['error.status.403'], de['list.forbidden.fix']],
    [
      'a run that was lost',
      move,
      { status: 503, code: 'TRANSIENT', retryable: true, details: { reason: 'run-lost' } },
      de['reason.bulkEntry.run-lost'],
      de['reason.bulkEntry.run-lost.fix'],
    ],
  ])('names cause and fix of %s', (_case, verb, over, message, fix) => {
    expect(fileReason(t, item(over), verb)).toEqual({ message, ...(fix === undefined ? {} : { fix }) })
  })

  it.each<[string, BulkVerb, boolean, string, string]>([
    ['moved, before another try', move, true, de['bulkJob.files.moveUnknown'], de['bulkJob.files.moveUnknown.fix']],
    ['moved', move, false, de['bulkJob.files.moveUnknown'], de['bulkJob.files.moveUnknown.lookFix']],
    [
      'deleted, before another try',
      purge,
      true,
      de['bulkJob.files.purgeUnknown'],
      de['bulkJob.files.purgeUnknown.fix'],
    ],
    ['deleted', purge, false, de['bulkJob.files.purgeUnknown'], de['bulkJob.files.purgeUnknown.lookFix']],
  ])('says it is unknown whether the file was %s', (_case, verb, retryable, message, fix) => {
    const said = fileReason(
      t,
      item({ status: 503, code: 'TRANSIENT', retryable, unknown: true, details: { reason: 'run-lost' } }),
      verb,
    )
    expect(said).toEqual({ message, fix })
    expect(said.message).toContain('unbekannt')
  })

  it('never calls a file an entry', () => {
    for (const catalog of [de, en]) {
      for (const [key, text] of Object.entries(catalog))
        if (key.startsWith('bulkJob.files.') && !key.endsWith('.used.fix'))
          expect(text).not.toMatch(/Eintr[aä]g|entr(y|ies)/i)
    }
  })
})

describe('why a file or folder was not deleted for good', () => {
  const boom = item({ status: 500, code: 'INTERNAL', message: 'boom', requestId: 'a1b2c3d4e5f6' })
  const errorId = { text: t('error.idSegment', { id: 'a1b2c3d4e5f6' }), errorId: 'a1b2c3d4e5f6' }

  it('names cause and fix of an error of the server as for any failed item, with the error id', () => {
    const said = {
      message: de['reason.serverError'],
      fix: de['reason.details.editor'],
      technical: [errorId],
      unworded: 'all',
    }

    expect(deleteReason(t, boom, 'file', 'a.png')).toEqual(said)
    expect(deleteReason(t, boom, 'folder', 'reisen')).toEqual(said)
  })

  it('says that the outcome is unknown where no answer came, in the words for a file or a folder', () => {
    const lost = item({ status: 0, code: 'INTERNAL', reached: false, write: true, requestId: 'a1b2c3d4e5f6' })

    expect(deleteReason(t, lost, 'file', 'a.png')).toEqual({
      message: `${de['error.unreached']} ${t('outcome.fileDelete', { name: 'a.png' })}`,
      fix: de['outcome.fileDelete.fix'],
      technical: [errorId],
    })
    expect(deleteReason(t, lost, 'folder', 'reisen')).toEqual({
      message: `${de['error.unreached']} ${t('outcome.folderDelete', { name: 'reisen' })}`,
      fix: de['outcome.folderDelete.fix'],
      technical: [errorId],
    })
  })

  it.each<[string, 'file' | 'folder', Partial<EachItemResult<unknown>>, string, string | undefined]>([
    ['a missing right', 'file', { status: 403, code: 'FORBIDDEN' }, de['error.status.403'], de['list.forbidden.fix']],
    ['a file that is gone', 'file', { status: 404, code: 'NOT_FOUND' }, de['bulkJob.files.purgedBefore'], undefined],
    [
      'a folder that is gone',
      'folder',
      { status: 404, code: 'NOT_FOUND' },
      de['media.move.folderGone'],
      de['media.move.folderGone.fix'],
    ],
    [
      'a folder that is not empty',
      'folder',
      { step: 'media.folderDelete', details: { reason: 'not-empty' } },
      de['reason.media.not-empty'],
      de['reason.media.not-empty.fix'],
    ],
  ])('names cause and fix of %s', (_case, kind, over, message, fix) => {
    expect(deleteReason(t, item(over), kind, 'reisen')).toEqual({ message, ...(fix === undefined ? {} : { fix }) })
  })

  it('says outside the report first which file or folder was not deleted', () => {
    expect(deleteFailure(t, boom, 'file', 'a.png')).toMatchObject({
      message: `a.png: Löschen fehlgeschlagen. ${de['reason.serverError']}`,
      fix: de['reason.details.editor'],
    })
    expect(deleteFailure(t, boom, 'folder', 'reisen')).toMatchObject({
      message: `Der Ordner reisen konnte nicht gelöscht werden. ${de['reason.serverError']}`,
      fix: de['reason.details.editor'],
    })
  })

  it('leaves an expired session and a changed account to their own words, without what failed in front', () => {
    expect(deleteFailure(t, item({ status: 401, code: 'UNAUTHENTICATED' }), 'file', 'a.png')).toBe(
      de['error.sessionExpiredShort'],
    )
    expect(deleteFailure(t, item({ status: 409, code: 'ACCOUNT_CHANGED' }), 'folder', 'reisen')).toMatchObject({
      silent: true,
    })
  })

  it('does not say outside the report that the delete failed where no answer came', () => {
    const lost = item({ status: 0, code: 'INTERNAL', reached: false, write: true })

    expect(deleteFailure(t, lost, 'file', 'a.png')).toEqual({
      message: `${de['error.unreached']} ${t('outcome.fileDelete', { name: 'a.png' })}`,
      fix: de['outcome.fileDelete.fix'],
    })
  })
})
