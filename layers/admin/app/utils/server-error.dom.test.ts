import { afterEach, describe, expect, it } from 'vitest'
import type { EachItemResult } from '../actions/types'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { answeredMessage, apiErrorDisplay, failureDisplay } from './api-failure'
import { jobRequestFailure } from './bulk-jobs'
import { resultReason } from './bulk-result'
import { fixOf, messageOf } from './display-text'
import { copyMessage } from './media-removal'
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

    expect(failureDisplay(t, lead, { ...answer, requestId: 'a1b2' })).toMatchObject({ technical: [{ errorId: 'a1b2' }] })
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

    const again = copyMessage(t, { kind: 'trash', ids: ['a'], again: true }, () => 'a.png')

    expect(messageOf(again)).toBe(`${t('media.trash.copyRetryAgain')} ${t('media.trash.copyFailedTrash', { names: 'a.png' })} ${cause}`)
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

describe('the sentences for an unexpected server error', () => {
  it.each([
    ['de', de, /unerwartet\w* Fehler|(Auf dem|Im) Server ist ein [\w ]*Fehler aufgetreten/i],
    ['en', en, /unexpected error|error occurred (on|in) the server|server ran into an error/i],
  ])('are one in the %s catalog, beside the one for an error of the page itself', (_lang, catalog, sentence) => {
    const found = Object.entries(catalog as Record<string, string>).filter(([, text]) => sentence.test(text)).map(([key]) => key)

    expect(found.sort()).toEqual(['reason.serverError', 'toast.unexpected'])
  })
})
