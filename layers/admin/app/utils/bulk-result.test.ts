import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { EachItemResult } from '../actions/types'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { interpolate } from '../i18n/translate'
import { entryFailure, isTriable, resultReason } from './bulk-result'

const admin = vi.hoisted(() => ({ value: false }))
vi.mock('./reason-text', async (original) => ({
  ...(await original<typeof import('./reason-text')>()),
  seesServerDetail: () => admin.value,
}))

const t = (key: string, params?: Record<string, unknown>) =>
  interpolate((de as Record<string, string>)[key] ?? key, params)
const item = (over: Partial<EachItemResult<unknown>> = {}): EachItemResult<unknown> => ({
  id: 'a',
  ok: false,
  status: 409,
  code: 'CONFLICT',
  message: 'content/default: "a" changed',
  retryable: false,
  reached: true,
  ...over,
})
const refs = (...of: [string, string[]][]) => of.map(([type, fields], i) => ({ type, id: `r${i}`, fields }))

describe('an entry that was written although the server was not ready for the rest', () => {
  const written = item({
    status: 503,
    code: 'TRANSIENT',
    retryable: true,
    step: 'site.indexPath:pages',
    written: true,
    details: { reason: 'site-paths-building' },
  })

  it('is not listed as not run, and says that it is stored', () => {
    expect(entryFailure(written, 'x').notRun).toBeUndefined()
    expect(resultReason(t, written).message).toBe(de['list.entryWritten'])
  })
})

describe('why an entry of a run failed', () => {
  it.each<[string, Partial<EachItemResult<unknown>>, string, string | undefined]>([
    [
      'a save elsewhere since',
      { details: { reason: 'stale', updatedAt: 9 } },
      de['list.statusStale'],
      de['list.statusStale.fix'],
    ],
    [
      'a version the list does not know',
      { status: undefined, code: 'VERSION_UNKNOWN', message: undefined, reached: false },
      de['list.statusVersionUnknown'],
      de['list.statusVersionUnknown.fix'],
    ],
    ['a missing right', { status: 403, code: 'FORBIDDEN' }, de['error.status.403'], de['list.forbidden.fix']],
    ['an entry deleted meanwhile', { status: 404, code: 'NOT_FOUND' }, de['list.entryGone'], de['list.entryGone.fix']],
    [
      'a busy server',
      { status: 503, code: 'TRANSIENT', retryable: true },
      de['list.entryBusy'],
      de['list.entryBusy.fix'],
    ],
    [
      'a link from another entry',
      { details: { referrers: refs(['pages', ['body']]) } },
      'Ein anderer Eintrag verweist noch darauf.',
      'Zuerst die Links in diesem Eintrag entfernen.',
    ],
    [
      'links from other entries',
      { details: { referrers: refs(['pages', ['body']], ['pages', ['body']]) } },
      '2 andere Einträge verweisen noch darauf.',
      'Zuerst die Links in diesen Einträgen entfernen.',
    ],
    [
      'a link and a collection below the page',
      { details: { referrers: refs(['pages', ['body']], ['settings', ['mounts.blog']]) } },
      `Ein anderer Eintrag verweist noch darauf. ${de['list.referencedMounted']}`,
      `Zuerst die Links in diesem Eintrag entfernen. ${de['list.referencedMounted.fix']}`,
    ],
    [
      'a collection below the page',
      { details: { referrers: refs(['settings', ['mounts.blog']]) } },
      de['reason.site.mount'],
      de['reason.site.mount.fix'],
    ],
    [
      'a run of the job that was lost',
      { status: 503, code: 'TRANSIENT', retryable: true, details: { reason: 'run-lost' } },
      de['reason.bulkEntry.run-lost'],
      de['reason.bulkEntry.run-lost.fix'],
    ],
    [
      'a job without the version',
      { status: 400, code: 'VALIDATION', details: { reason: 'version-missing' } },
      de['reason.bulkEntry.version-missing'],
      de['reason.bulkEntry.version-missing.fix'],
    ],
    [
      'a run lost after the change',
      { status: 503, code: 'TRANSIENT', written: true, details: { reason: 'written-before-lost-outcome' } },
      de['reason.bulkEntry.written-before-lost-outcome'],
      de['reason.bulkEntry.written-before-lost-outcome.fix'],
    ],
    [
      'a step that failed after the change',
      { status: 500, code: 'INTERNAL', written: true, runId: 'r1', step: 'delivery.mark' },
      de['list.entryWritten'],
      de['list.entryWritten.fix'],
    ],
  ])('names cause and fix of %s', (_case, over, message, fix) => {
    expect(resultReason(t, item(over))).toEqual({ message, ...(fix === undefined ? {} : { fix }) })
  })

  it('names how much a save would delete and how many hidden blocks would show, and no value', () => {
    const details: ApiErrorDetails = {
      reason: 'undeclared',
      total: 3,
      unhidden: 1,
      places: [{ kind: 'member', name: 'secret', path: '/body/0' }],
    }
    const said = resultReason(t, item({ step: 'content.update:pages', details }))
    expect(said).toEqual({
      message: `${interpolate(de['reason.content.undeclared.counted_other'], { n: 3 })} ${de['reason.content.undeclared.unhidden_one']}`,
      fix: de['reason.content.undeclared.fix'],
    })
    expect(said.message).not.toContain('secret')
  })

  it('gives an editor the error id of a failure nothing words, never the text of the server', () => {
    expect(
      resultReason(t, item({ status: 500, code: 'INTERNAL', message: 'content/default: boom', runId: 'r1' })),
    ).toEqual({
      message: de['reason.serverError'],
      fix: de['reason.details.editor'],
      unworded: 'all',
      technical: [{ text: de['error.idSegment'].replace('{id}', 'r1'), errorId: 'r1' }],
    })
  })

  it.each([
    ['no answer', { status: 0, code: 'INTERNAL', reached: false, requestId: 'r1' }],
    ['a gateway without an answer', { status: 502, code: 'INTERNAL', reached: false }],
    ['an answer that came too late', { status: 504, code: 'INTERNAL' }],
  ])('does not know after %s whether the entry was changed, and says where to look', (_case, over) => {
    expect(resultReason(t, item(over))).toEqual({
      message: de['list.entryUnanswered'],
      fix: de['list.entryUnanswered.fix'],
    })
  })

  it('says that something in front of the server refused the request', () => {
    expect(resultReason(t, item({ status: 403, code: 'INTERNAL', reached: false })).fix).toBe(
      de['error.refusedInFront.fix'],
    )
  })

  it('names the proxy status of an entry without an answer to an administrator only', () => {
    onTestFinished(() => {
      admin.value = false
    })
    const gateway = item({ status: 504, code: 'TIMEOUT', reached: false })
    expect(resultReason(t, gateway).technical).toBeUndefined()
    admin.value = true

    expect(resultReason(t, gateway).technical?.map((part) => part.text)).toEqual([
      t('error.proxyAnswer', { status: 504 }),
    ])
  })

  it.each([de, en])('names the button that renders everything again by its label', (catalog) => {
    for (const key of ['list.entryWritten.adminFix', 'reason.bulkEntry.written-before-lost-outcome.adminFix'] as const)
      expect(catalog[key]).toContain(catalog['delivery.publishAll'])
  })

  it('offers another try only where one can go through', () => {
    expect(isTriable(item({ retryable: true, status: 503 }))).toBe(true)
    expect(isTriable(item({ status: 500 }))).toBe(true)
    expect(isTriable(item({ reached: false, status: 0 }))).toBe(true)
    expect(isTriable(item())).toBe(false)
    expect(isTriable(item({ status: 500, written: true }))).toBe(false)
    expect(isTriable(item({ reached: false, code: 'VERSION_UNKNOWN' }))).toBe(false)
  })
})
