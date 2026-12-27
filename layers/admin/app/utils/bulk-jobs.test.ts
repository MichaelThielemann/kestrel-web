import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { BulkJob, BulkJobFailure } from '#kestrel-admin/types/api'
import { de } from '../i18n/de'
import { interpolate } from '../i18n/translate'
import { failureDisplay, outcomeWords } from './api-failure'
import {
  bulkJobText,
  failedItem,
  hasOutcomeToShow,
  isUnderWay,
  jobRequestFailure,
  jobStateText,
  jobTitle,
  runsAsJob,
  severalText,
  troubleText,
  verbOf,
} from './bulk-jobs'
import { actionLabel } from './bulk-outcome'
import { fixOf } from './display-text'
import type { RestoreNotes } from './restore-notes'

const t = (key: string, params?: Record<string, unknown>) =>
  interpolate((de as Record<string, string>)[key] ?? key, params)
const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 25,
  done: 10,
  failed: 0,
  open: 15,
  retryable: 0,
  state: 'running',
  ...over,
})
const failure = (over: Partial<BulkJobFailure> = {}): BulkJobFailure => ({
  id: 'a',
  code: 'CONFLICT',
  message: 'content/default: "a" changed',
  retryable: false,
  ...over,
})
const pages = boundaryCast<AdminCollection>({ name: 'pages', capabilities: {} }, 'host')

describe('why a request about a job failed', () => {
  const lead = de['bulkJob.resultFailed']
  const refusal = (reason: string) => ({
    status: 409,
    code: 'CONFLICT',
    message: 'raw',
    step: 'bulk.cancel',
    details: { reason },
  })
  it.each<[string, Parameters<typeof jobRequestFailure>[1], string, string]>([
    [
      'an error of the server',
      { status: 500, code: 'INTERNAL', message: 'boom', reached: true },
      de['reason.serverError'],
      de['reason.details.editor'],
    ],
    [
      'a busy server',
      { status: 503, code: 'TRANSIENT', message: 'busy', retryable: true, reached: true },
      de['editor.retryable'],
      de['editor.retryable.fix'],
    ],
    ['a refusal', refusal('ended'), de['reason.bulk.ended'], de['reason.bulk.ended.fix']],
    [
      'a missing right',
      { status: 403, code: 'FORBIDDEN', message: 'raw' },
      de['error.status.403'],
      de['list.forbidden.fix'],
    ],
    [
      'a lost connection',
      { status: 0, code: 'INTERNAL', message: '', reached: false },
      de['error.unreached'],
      de['error.unreached.fix'],
    ],
  ])('names cause and fix of %s', (_case, answer, cause, fix) => {
    expect(failureDisplay(t, jobRequestFailure(t, answer, lead), answer, { id: false })).toEqual({
      message: `${lead} ${cause}`,
      fix,
    })
  })

  it('takes the fix of the caller where no answer came', () => {
    expect(
      fixOf(
        failureDisplay(t, jobRequestFailure(t, { status: 0, reached: false }, lead), {
          status: 0,
          reached: false,
          write: true,
          outcome: outcomeWords(t, 'jobStart'),
        }),
      ),
    ).toBe(de['outcome.jobStart.fix'])
  })

  it.each([
    ['a body a proxy found too large', 413, de['error.tooLargeInFront.fix']],
    ['a server that is away', 503, de['error.unavailable.fix']],
  ])('does not advise checking the connection after %s', (_case, status, fix) => {
    const answer = { status, reached: false }

    expect(fixOf(failureDisplay(t, jobRequestFailure(t, answer, lead), answer))).toBe(fix)
  })
})

describe('which way an action takes', () => {
  const route = { method: 'POST', path: '/admin/pages/bulk/publish' } as const

  it('is a job above the limit, where the action has a start route', () => {
    expect(runsAsJob(route, 21, 20)).toBe(true)
    expect(runsAsJob(route, 20, 20)).toBe(false)
    expect(runsAsJob(undefined, 21, 20)).toBe(false)
  })

  it.each([
    ['40', 40],
    [1, 1],
    [0, 20],
    [-1, 20],
    ['', 20],
    ['many', 20],
    [undefined, 20],
  ])('takes the limit %j of the runtime config as %i', (value, limit) => {
    expect(runsAsJob(route, limit, value)).toBe(false)
    expect(runsAsJob(route, limit + 1, value)).toBe(true)
  })
})

describe('the state of a job', () => {
  it.each([
    ['running', {}, true],
    ['cancelling', {}, true],
    ['finished', { expiresAt: 5 }, false],
    ['cancelled', { expiresAt: 5 }, false],
    ['stopped', {}, false],
    ['a state of a newer server', {}, true],
    ['a state of a newer server', { expiresAt: 5 }, false],
  ])('%s with %j is under way: %s', (state, over, expected) => {
    expect(isUnderWay(job({ state, ...over }))).toBe(expected)
  })

  it('has something to look at once it ended with failures or with entries left', () => {
    expect(hasOutcomeToShow(job({ state: 'finished', done: 25, open: 0, expiresAt: 5 }))).toBe(false)
    expect(hasOutcomeToShow(job({ state: 'finished', done: 24, failed: 1, open: 0, expiresAt: 5 }))).toBe(true)
    expect(hasOutcomeToShow(job({ state: 'cancelled', expiresAt: 5 }))).toBe(true)
    expect(hasOutcomeToShow(job({ state: 'stopped' }))).toBe(true)
    expect(hasOutcomeToShow(job({ failed: 1 }))).toBe(false)
  })

  it('has something to look at where every entry came back but some need a look, not where that is not known', () => {
    const restored = job({ action: 'restore', state: 'finished', total: 25, done: 25, open: 0, expiresAt: 5 })
    expect(hasOutcomeToShow({ ...restored, notes: { incomplete: 0, unoffered: 0 } })).toBe(false)
    expect(hasOutcomeToShow({ ...restored, notes: { incomplete: 1, unoffered: 0 } })).toBe(true)
    expect(hasOutcomeToShow({ ...restored, notes: { incomplete: 0, unoffered: 2 } })).toBe(true)
    expect(hasOutcomeToShow({ ...restored, notes: null })).toBe(false)
  })

  it('says of a restore how many entries need a look, and nothing of that where it is not known', () => {
    const restored = job({ action: 'restore', state: 'finished', total: 25, done: 25, open: 0, expiresAt: 5 })
    const said = (notes: RestoreNotes | null) =>
      bulkJobText(t, { ...restored, notes }, { kind: 'restore', to: 'Seiten', emptyAsDraft: true })
    expect(said({ incomplete: 3, unoffered: 1 })).toEqual({
      tone: 'warning',
      text: {
        message:
          '25 Einträge in „Seiten“ wiederhergestellt. 3 Einträge kamen als Entwürfe zurück: Pflichtfelder sind leer. 1 wiederhergestellter Eintrag enthält nicht mehr verfügbare Werte.',
      },
    })
    expect(said({ incomplete: 0, unoffered: 2 }).text.message).toBe(
      '25 Einträge in „Seiten“ wiederhergestellt. 2 wiederhergestellte Einträge enthalten nicht mehr verfügbare Werte.',
    )
    expect(said({ incomplete: 0, unoffered: 0 })).toEqual({
      tone: 'success',
      text: { message: '25 Einträge in „Seiten“ wiederhergestellt.' },
    })
    expect(said(null)).toEqual({ tone: 'success', text: { message: '25 Einträge in „Seiten“ wiederhergestellt.' } })
  })

  it('says it also where some were refused or the restore ended early', () => {
    const notes = { incomplete: 1, unoffered: 0 }
    const said = (over: Partial<BulkJob>) =>
      bulkJobText(
        t,
        { ...job({ action: 'restore', total: 25, expiresAt: 5, ...over }), notes },
        { kind: 'restore', to: 'Seiten' },
      ).text.message
    expect(said({ state: 'finished', done: 24, failed: 1, open: 0 })).toBe(
      '24 Einträge in „Seiten“ wiederhergestellt, 1 mit Fehlern. In 1 Eintrag sind Pflichtfelder leer.',
    )
    expect(said({ state: 'cancelled', done: 10, open: 15 })).toBe(
      'Wiederherstellen abgebrochen: 10 erledigt, 15 nicht ausgeführt. In 1 Eintrag sind Pflichtfelder leer.',
    )
    expect(
      said({ state: 'stopped', done: 10, open: 15, stop: { code: 'right-withdrawn', message: '', fix: '' } }),
    ).toBe(
      `Wiederherstellen angehalten: 10 erledigt, 15 nicht ausgeführt. In 1 Eintrag sind Pflichtfelder leer. ${de['reason.bulkStop.right-withdrawn']}`,
    )
  })
})

describe('the action of a job', () => {
  const withSteps = boundaryCast<AdminCollection>(
    {
      ...pages,
      transitions: [
        { name: 'publish', from: ['draft'], to: 'live', comment: 'none' },
        { name: 'sendBack', from: ['live'], to: 'draft', comment: 'none' },
      ],
      workflowLabels: { transitions: { sendBack: { de: 'Zurückgeben' } } },
    },
    'host',
  )

  it('is worded as the list words it', () => {
    expect(verbOf(job(), pages, t, 'de')).toEqual({ kind: 'publish' })
    expect(verbOf(job({ action: 'unpublish' }), pages, t, 'de')).toEqual({ kind: 'unpublish' })
    expect(verbOf(job({ action: 'delete' }), pages, t, 'de')).toEqual({ kind: 'delete' })
    expect(
      verbOf(job({ action: 'delete' }), { ...pages, capabilities: { trash: { method: 'GET', path: '/x' } } }, t, 'de'),
    ).toEqual({ kind: 'trash', from: 'Pages' })
    expect(verbOf(job({ action: 'restore' }), pages, t, 'de')).toEqual({ kind: 'restore', to: 'Pages' })
    const withState = { ...pages, translatable: true, workflow: { field: 'status', live: 'published', draft: 'draft' } }
    const restores = (collection: AdminCollection) => verbOf(job({ action: 'restore' }), collection, t, 'de')
    expect(
      restores({ ...withState, fields: { status: { type: 'enum', required: true, unique: false, localized: true } } }),
    ).toEqual({ kind: 'restore', to: 'Pages', emptyAsDraft: true })
    expect(restores({ ...withState, translatable: false })).toEqual({
      kind: 'restore',
      to: 'Pages',
      emptyAsDraft: true,
    })
    expect(restores(withState)).toEqual({ kind: 'restore', to: 'Pages' })
    expect(verbOf(job({ action: 'transition-publish' }), withSteps, t, 'de')).toEqual({
      kind: 'step',
      label: 'Veröffentlichen',
    })
    expect(verbOf(job({ action: 'transition-sendBack' }), withSteps, t, 'de')).toEqual({
      kind: 'step',
      label: 'Zurückgeben',
    })
  })

  it('tells deleting entries from a step of the workflow named delete', () => {
    const named = boundaryCast<AdminCollection>(
      {
        ...pages,
        transitions: [{ name: 'delete', from: ['live'], to: 'draft', comment: 'none' }],
        workflowLabels: { transitions: { delete: { de: 'Ausmustern' } } },
      },
      'host',
    )
    expect(verbOf(job({ action: 'transition-delete' }), named, t, 'de')).toEqual({ kind: 'step', label: 'Ausmustern' })
    expect(verbOf(job({ action: 'delete' }), named, t, 'de')).toEqual({ kind: 'delete' })
  })

  it('never shows the name of an action this admin does not know', () => {
    const verb = verbOf(job({ action: 'purgeAll' }), pages, t, 'de')
    expect(verb).toEqual({ kind: 'step', label: 'Sammelaktion' })
    expect(verbOf(job({ action: 'purgeAll' }), undefined, t, 'de')).toEqual(verb)
  })

  it('has a name for a line and a button', () => {
    expect(actionLabel(t, { kind: 'trash' })).toBe('Löschen')
    expect(actionLabel(t, { kind: 'step', label: 'Zurückgeben' })).toBe('Zurückgeben')
  })
})

describe('the line of a job', () => {
  const said = (over: Partial<BulkJob>) => bulkJobText(t, job(over), { kind: 'publish' })

  it('says how far it is and that the tab may close', () => {
    expect(said({ done: 78, failed: 2, open: 120, total: 200 })).toEqual({
      tone: 'info',
      text: { message: 'Veröffentlichen: 80 von 200. Sie können den Tab schließen.' },
    })
  })

  it('says that what is under way still ends', () => {
    expect(said({ state: 'cancelling' })).toEqual({
      tone: 'info',
      text: { message: 'Veröffentlichen wird abgebrochen: 10 von 25. Was gerade läuft, endet noch.' },
    })
  })

  it('says what a cancelled job left', () => {
    expect(said({ state: 'cancelled', total: 200, done: 120, open: 80 })).toEqual({
      tone: 'warning',
      text: { message: 'Veröffentlichen abgebrochen: 120 erledigt, 80 nicht ausgeführt.' },
    })
  })

  it('gives cause and fix of a halted one', () => {
    expect(
      said({
        state: 'stopped',
        done: 4,
        open: 21,
        stop: { code: 'right-withdrawn', message: 'server text', fix: 'server fix' },
      }),
    ).toEqual({
      tone: 'warning',
      text: {
        message: `Veröffentlichen angehalten: 4 erledigt, 21 nicht ausgeführt. ${de['reason.bulkStop.right-withdrawn']}`,
        fix: de['reason.bulkStop.right-withdrawn.fix'],
      },
    })
  })

  it('keeps a cause without words from an editor and says whom to ask', () => {
    const stop = { code: 'quota', message: 'the quota is used up', fix: 'raise it' }
    const parts = said({ state: 'stopped', done: 4, open: 21, stop }).text
    expect(JSON.stringify(parts)).not.toContain('quota')
    expect(parts.fix).toBe(de['reason.details.editor'])
  })

  it('counts a finished one like the list does', () => {
    expect(said({ state: 'finished', done: 22, failed: 3, open: 0 })).toEqual({
      tone: 'warning',
      text: { message: '22 veröffentlicht, 3 mit Fehlern.' },
    })
  })

  it('says of one without a failure only what it did', () => {
    expect(said({ state: 'finished', done: 25, open: 0 })).toEqual({
      tone: 'success',
      text: { message: '25 veröffentlicht.' },
    })
    expect(jobTitle(t, job({ state: 'finished', done: 25, open: 0 }), { kind: 'publish' })).toBe(
      'Veröffentlichen beendet',
    )
  })

  it('says why a job on a copy of the data does not move', () => {
    const rests = { code: 'local-start', message: 'server text', fix: 'server fix' }
    expect(said({ rests, done: 0, open: 25 })).toEqual({
      tone: 'warning',
      text: { message: `Veröffentlichen ruht. ${de['reason.bulk.local-start']}`, fix: de['reason.askAdministrator'] },
    })
  })

  it('takes a state it does not know for one that says no more than the counts', () => {
    expect(said({ state: 'paused', expiresAt: 5 })).toEqual({
      tone: 'info',
      text: { message: 'Veröffentlichen: 10 erledigt, 15 nicht ausgeführt.' },
    })
  })
})

describe('the result of a job', () => {
  const said = (over: Partial<BulkJob>) => [
    jobTitle(t, job(over), { kind: 'publish' }),
    jobStateText(t, job(over)).text.message,
  ]

  it.each<[Partial<BulkJob>, string, string]>([
    [{}, 'Veröffentlichen läuft', '10 von 25. Sie können den Tab schließen.'],
    [{ state: 'cancelling' }, 'Veröffentlichen wird abgebrochen', '10 von 25. Was gerade läuft, endet noch.'],
    [{ state: 'cancelled' }, 'Veröffentlichen abgebrochen', '10 erledigt, 15 nicht ausgeführt.'],
    [
      { state: 'stopped', stop: { code: 'right-withdrawn', message: '', fix: '' } },
      'Veröffentlichen angehalten',
      `10 erledigt, 15 nicht ausgeführt. ${de['reason.bulkStop.right-withdrawn']}`,
    ],
    [{ rests: { code: 'local-start', message: '', fix: '' } }, 'Veröffentlichen ruht', de['reason.bulk.local-start']],
    [{ state: 'paused', expiresAt: 5 }, 'Veröffentlichen beendet', '10 erledigt, 15 nicht ausgeführt.'],
  ])('says for %j what the title does not', (over, title, below) => {
    expect(said(over)).toEqual([title, below])
  })

  it('counts a change that is stored and failed afterwards as failed, not as not made', () => {
    expect(jobTitle(t, job({ state: 'finished', done: 24, failed: 1, open: 0 }), { kind: 'delete' })).toBe(
      'Löschen: 1 von 25 mit Fehlern',
    )
  })
})

describe('what is said while the state of the jobs cannot be read', () => {
  it('asks to check the connection only where no answer came', () => {
    expect(troubleText(t, 'away', 1).fix).toContain('Internetverbindung')
    expect(troubleText(t, 'failing', 1)).toEqual({ message: de['bulkJob.failing_one'], fix: de['bulkJob.failing.fix'] })
    expect(troubleText(t, 'failing', 2).message).toBe(de['bulkJob.failing_other'])
  })
})

describe('a failed entry of a job', () => {
  it('has the shape of an entry the browser sent itself', () => {
    expect(failedItem(failure({ step: 'content.expect:pages', details: { reason: 'stale', updatedAt: 9 } }))).toEqual({
      id: 'a',
      ok: false,
      status: 409,
      code: 'CONFLICT',
      message: 'content/default: "a" changed',
      retryable: false,
      step: 'content.expect:pages',
      details: { reason: 'stale', updatedAt: 9 },
      reached: true,
    })
  })

  it('keeps apart whether a change is stored and whether anybody knows', () => {
    expect(failedItem(failure({ written: true }))).toMatchObject({ written: true })
    const unknown = failedItem(failure({ writtenUnknown: true }))
    expect(unknown).toMatchObject({ unknown: true })
    expect(unknown).not.toHaveProperty('written')
  })

  it.each([
    ['VALIDATION', {}, 400],
    ['FORBIDDEN', {}, 403],
    ['NOT_FOUND', {}, 404],
    ['CONFLICT', {}, 409],
    ['INTERNAL', {}, 500],
    ['TRANSIENT', {}, 503],
    ['LOCKED', {}, 409],
    ['BROKEN', { runId: 'r1' }, 500],
    ['BUSY', { retryable: true }, 503],
  ])('counts the code %s with %j as status %i', (code, over, status) => {
    expect(failedItem(failure({ code, ...over })).status).toBe(status)
  })
})

describe('severalText', () => {
  it('says that everything is done only where it is', () => {
    const done = job({ state: 'finished', done: 25, open: 0, expiresAt: 5 })
    expect(severalText(t, [done, done])).toEqual({ tone: 'info', text: { message: '2 Aufträge sind beendet.' } })
    expect(severalText(t, [done, job({ state: 'finished', done: 24, failed: 1, open: 0, expiresAt: 5 })])).toEqual({
      tone: 'warning',
      text: { message: '2 Aufträge sind beendet, aber nicht alles ist erledigt.' },
    })
  })
})
