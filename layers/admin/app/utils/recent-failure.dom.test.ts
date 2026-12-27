import { afterEach, describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { holdSystemManager } from './reason-text'
import { recentFailure } from './recent-failure'

const t = catalogTranslate('de')
const LOG = de['reason.details.admin']
const SERVER = 'Einzelheiten stehen in der Meldung des Servers.'
const REFERRAL = de['reason.details.editor']
const failed = (status: number, code?: string, message?: string) => ({
  status,
  ...(code ? { code } : {}),
  ...(message ? { message } : {}),
})

afterEach(() => holdSystemManager(false))

describe('a recent failure without a reason', () => {
  it.each([
    [401, 'UNAUTHENTICATED', 'Die Anfrage kam ohne gültige Anmeldung.'],
    [404, 'NOT_FOUND', 'Das Ziel wurde nicht gefunden.'],
    [400, 'VALIDATION', 'Die gesendeten Werte sind ungültig.'],
    [429, 'RATE_LIMITED', 'Es kamen zu viele Anfragen.'],
  ])('says of status %i with %s what is known, with no pointer', (status, code, sentence) => {
    for (const manages of [true, false]) {
      holdSystemManager(manages)
      expect(recentFailure(t, failed(status, code))).toEqual({ cause: sentence, server: null })
      expect(recentFailure(t, failed(status, code, 'raw text'))).toEqual({
        cause: sentence,
        server: manages ? 'raw text' : null,
      })
    }
  })

  it.each([
    [403, 'FORBIDDEN', 'Die Anfrage war nicht erlaubt.'],
    [409, 'CONFLICT', 'Der Server nennt keinen bekannten Grund.'],
    [415, 'UNSUPPORTED', 'Der Server nennt keinen bekannten Grund.'],
  ])(
    'points from status %i with %s to the message of the server, and to the log without one',
    (status, code, sentence) => {
      holdSystemManager(true)
      expect(recentFailure(t, failed(status, code, 'raw text'))).toEqual({
        cause: `${sentence} ${SERVER}`,
        server: 'raw text',
      })
      expect(recentFailure(t, failed(status, code))).toEqual({ cause: `${sentence} ${LOG}`, server: null })
    },
  )

  it('refers who may not manage the system to an administrator where there would be a pointer', () => {
    expect(recentFailure(t, failed(403, 'FORBIDDEN', 'raw text'))).toEqual({
      cause: 'Die Anfrage war nicht erlaubt.',
      fix: REFERRAL,
      server: null,
    })
    expect(recentFailure(t, failed(409, 'CONFLICT', 'raw text'))).toEqual({
      cause: de['reason.unknownCause'],
      fix: REFERRAL,
      server: null,
    })
  })

  it('words a server error like any other place', () => {
    holdSystemManager(true)
    expect(recentFailure(t, failed(500, 'INTERNAL', 'raw text'))).toEqual({
      cause: `Im Server ist ein unerwarteter Fehler aufgetreten. ${LOG}`,
      server: 'raw text',
    })
    holdSystemManager(false)
    expect(recentFailure(t, failed(503))).toEqual({
      cause: 'Im Server ist ein unerwarteter Fehler aufgetreten.',
      fix: REFERRAL,
      server: null,
    })
  })

  it('names no account and no person in any language', () => {
    for (const catalog of [de, en] as Record<string, string>[]) {
      const sentences = Object.entries(catalog)
        .filter(([key]) => key.startsWith('reason.request.'))
        .map(([, text]) => text)
      expect(sentences.length).toBe(5)
      expect(sentences.filter((text) => /Konto|Account|account|Benutzer|user|Sie |You /.test(text))).toEqual([])
    }
  })
})

describe('a recent failure with a reason', () => {
  it('reads by the reason, whatever its code', () => {
    holdSystemManager(true)
    expect(
      recentFailure(t, {
        status: 403,
        code: 'FORBIDDEN',
        reason: 'storage-full',
        step: 'blobstore.put',
        message: 'put failed',
      }).cause,
    ).toBe(de['reason.storage.storage-full'])
    expect(
      recentFailure(t, { status: 500, code: 'INTERNAL', reason: 'storage-full', step: 'blobstore.put' }).cause,
    ).toBe(de['reason.storage.storage-full'])
  })
})
