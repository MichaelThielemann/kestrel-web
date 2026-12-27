import { afterEach, describe, expect, it } from 'vitest'
import type { EachItemResult } from '../actions/types'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { answeredMessage, apiErrorDisplay, failureDisplay, withOwnFix } from './api-failure'
import { jobRequestFailure } from './bulk-jobs'
import { resultReason } from './bulk-result'
import { fixOf, messageOf, plainText, technicalOf } from './display-text'
import { bulkFailureText, copyMessage } from './media-removal'
import { holdSystemManager } from './reason-text'
import { ApiError } from '#kestrel-core/app/utils/api-error'

const t = catalogTranslate('de')
const CAUSE = 'Im Server ist ein unerwarteter Fehler aufgetreten.'
const POINTER = 'Einzelheiten stehen im Server-Protokoll.'
const REFERRAL = 'Ein Administrator kann das prüfen.'
const lead = 'Die Mediathek konnte nicht geladen werden.'
const answer = { status: 500, code: 'INTERNAL', message: 'content/default: boom', reached: true }
const item: EachItemResult<unknown> = { id: 'a', ok: false, ...answer, retryable: false }

afterEach(() => holdSystemManager(false))

describe.each([
  ['somebody who manages the system', true, `${CAUSE} ${POINTER}`, undefined],
  ['anybody else', false, CAUSE, REFERRAL],
])('an answered server error without a known reason, for %s', (_reader, manages, cause, fix) => {
  const expected = { message: `${lead} ${cause}`, fix }
  const said = (text: Parameters<typeof messageOf>[0]) => ({ message: messageOf(text), fix: fixOf(text) })

  it('reads the same as a toast, as a failed load and from the answer alone', () => {
    holdSystemManager(manages)

    expect(said(failureDisplay(t, lead, answer))).toEqual(expected)
    expect(said(apiErrorDisplay(t, new ApiError(500, 'boom'), lead))).toEqual(expected)
    expect(said(answeredMessage(t, answer, lead))).toEqual(expected)
    expect(said(failureDisplay(t, answeredMessage(t, answer, lead), answer))).toEqual(expected)
  })

  it('keeps the error id apart', () => {
    holdSystemManager(manages)

    expect(failureDisplay(t, lead, { ...answer, requestId: 'a1b2' })).toMatchObject({
      technical: [{ errorId: 'a1b2' }],
    })
  })

  it('reads the same for a bulk result', () => {
    holdSystemManager(manages)

    expect(said(resultReason(t, item))).toEqual({ message: cause, fix })
  })

  it('reads the same for a request about a job', () => {
    holdSystemManager(manages)

    expect(said(jobRequestFailure(t, answer, lead))).toEqual(expected)
  })

  it('reads the same in the message about a public copy', () => {
    holdSystemManager(manages)

    const again = copyMessage(
      t,
      { kind: 'trash', ids: ['a'], again: true, failure: { id: 'a', ...answer } },
      () => 'a.png',
    )

    expect(messageOf(again)).toBe(
      `${t('media.trash.copyRetryAgain')} ${t('media.trash.copyFailedTrash', { names: 'a.png' })} ${cause}`,
    )
    expect(fixOf(again)).toBe(fix)
  })
})

describe('an answered failure the server error sentence is not for', () => {
  it.each([
    ['a reason the admin words', { status: 500, details: { reason: 'storage-full' }, step: 'blobstore.put' }],
    ['a reason it has no words for', { status: 500, details: { reason: 'something-new' } }],
    ['no answer', { status: 0, reached: false }],
    ['an answer of a proxy', { status: 502, reached: false }],
    ['a time limit', { status: 504 }],
    ['a request the server asks to repeat', { status: 503, retryable: true }],
    ['an expired session', { status: 401, code: 'UNAUTHENTICATED' }],
    ['a refusal', { status: 409 }],
  ])('leaves %s as it was', (_case, trace) => {
    holdSystemManager(true)

    expect(messageOf(failureDisplay(t, lead, trace))).not.toContain(CAUSE)
    expect(messageOf(answeredMessage(t, trace, lead))).not.toContain(CAUSE)
  })
})

describe.each([
  ['somebody who manages the system', true],
  ['anybody else', false],
])('a failure no answer of the server backs, for %s', (_reader, manages) => {
  const page = manages ? de['error.serverLog.fix'] : REFERRAL

  it('is not put on the server in a bulk removal', () => {
    holdSystemManager(manages)

    const said = bulkFailureText(t, { id: 'a', message: '', status: 0, code: 'MYSTERY', reached: true }, '')

    expect(messageOf(said)).toBe(de['list.entryFailed'])
    expect(fixOf(said)).toBe(page)
  })

  it('is not put on the server in the message about a public copy without a failed request', () => {
    holdSystemManager(manages)

    const again = copyMessage(t, { kind: 'trash', ids: ['a'], again: true }, () => 'a.png')

    expect(messageOf(again)).toBe(
      `${t('media.trash.copyRetryAgain')} ${t('media.trash.copyFailedTrash', { names: 'a.png' })}`,
    )
    expect(fixOf(again)).toBe(page)
  })
})

it('points somebody who manages the system to the server log once in the message about a public copy', () => {
  holdSystemManager(true)

  const again = copyMessage(
    t,
    { kind: 'trash', ids: ['a'], again: true, failure: { id: 'a', ...answer, details: { reason: 'something-new' } } },
    () => 'a.png',
  )

  expect(plainText(again).match(/Server-Protokoll/g)).toHaveLength(1)
})

describe.each([
  ['somebody who manages the system', true],
  ['anybody else', false],
])('a request about a job that the server error sentence is not for, for %s', (_reader, manages) => {
  it.each([
    ['a time limit', { status: 504 }],
    ['a reason without words', { status: 500, details: { reason: 'something-new' } }],
  ])('reads %s as before', (_case, trace) => {
    holdSystemManager(manages)

    const said = jobRequestFailure(t, { code: 'INTERNAL', message: '', reached: true, ...trace }, lead)

    expect(messageOf(said)).toBe(`${lead} ${de['bulkJob.serverError']}`)
    expect(fixOf(said)).toBe(manages ? de['bulkJob.serverError.adminFix'] : de['bulkJob.serverError.fix'])
  })
})

describe('the error id of a bulk result row', () => {
  const run = { ...item, runId: 'r1' }

  it.each([
    ['somebody who manages the system', true],
    ['anybody else', false],
  ])('stands beside a cause nothing words, for %s', (_reader, manages) => {
    holdSystemManager(manages)

    expect(technicalOf(resultReason(t, run)).filter((part) => part.errorId === 'r1')).toHaveLength(1)
    expect(technicalOf(resultReason(t, run)).some((part) => part.server)).toBe(manages)
  })

  it('stays with system managers beside a worded cause', () => {
    const worded = { ...run, details: { reason: 'storage-full' }, step: 'blobstore.put' }

    expect(technicalOf(resultReason(t, worded))).toEqual([])
  })
})

describe('the own fix of a place', () => {
  it.each([
    ['is not added after an unexpected server error', 'Lead.', { status: 500 }, undefined],
    ['is added after another failure', 'Lead.', { status: 409 }, 'Own.'],
    ['does not replace the one the text has', { message: 'Lead.', fix: 'Kept.' }, { status: 409 }, 'Kept.'],
  ])('%s', (_case, text, trace, fix) => {
    holdSystemManager(true)

    expect(fixOf(withOwnFix(text, trace, 'Own.'))).toBe(fix)
  })
})

it.each([
  ['de', de, 'Die Anmeldung ist fehlgeschlagen.'],
  ['en', en, 'The sign-in failed.'],
])('says in %s only that the sign-in failed, before the cause', (_lang, catalog, sentence) => {
  expect(catalog['login.error']).toBe(sentence)
})

describe('the sentences for an unexpected server error', () => {
  it.each([
    ['de', de, /unerwartet\w* Fehler|(Auf dem|Im) Server ist ein [\w ]*Fehler aufgetreten/i],
    ['en', en, /unexpected error|error occurred (on|in) the server|server ran into an error/i],
  ])(
    'are one in the %s catalog, beside those for other causes: an error of the page, a time limit of a job or of a file',
    (_lang, catalog, sentence) => {
      const found = Object.entries(catalog as Record<string, string>)
        .filter(([, text]) => sentence.test(text))
        .map(([key]) => key)

      expect(found.sort()).toEqual([
        'bulkJob.serverError',
        'list.entryFailed',
        'mediaConflict.serverError',
        'reason.serverError',
        'toast.unexpected',
      ])
    },
  )
})
