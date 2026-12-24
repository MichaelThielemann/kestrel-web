import { describe, expect, it, vi } from 'vitest'
import { catalogEntry, catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import * as apiFailureModule from './api-failure'
import { answeredMessage, apiErrorDisplay, apiErrorText, errorIdPart, failureDisplay, failureParts, failureText, retryableMessage, serverDetail } from './api-failure'

const unsaved = vi.hoisted(() => ({ value: false }))

vi.mock('../composables/useUnsavedGuard', () => ({ hasUnsavedChanges: () => unsaved.value }))

describe('api-failure.ts exports', () => {
  it('never exports mediaFileUrl, which would build a download URL without the downloadMedia capability', () => {
    expect('mediaFileUrl' in apiFailureModule).toBe(false)
  })
})

describe('retryableMessage', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('names the Retry-After seconds when the body carries them', () => {
    expect(retryableMessage(t, { retryAfterSeconds: 12 })).toBe('editor.retryableIn:{"seconds":12}')
  })

  it('falls back to the plain message without them', () => {
    expect(retryableMessage(t, undefined)).toBe('editor.retryable')
    expect(retryableMessage(t, { retryAfterSeconds: 0 })).toBe('editor.retryable')
  })

  it('words an atomic group that ran out of time as rolled back instead of asking to retry, whatever the wait', () => {
    expect(retryableMessage(t, { reason: 'scope-timeout', pipeline: 'updatePage' })).toBe('error.reason.scopeTimeout')
    expect(retryableMessage(t, { reason: 'scope-timeout', retryAfterSeconds: 5 })).toBe('error.reason.scopeTimeout')
  })
})

describe('failureText', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  const id = (value: string) => t('error.id', { id: value })
  const segment = (value: string) => t('error.idSegment', { id: value })

  const timeout = { status: 503, requestId: 'a1b2c3d4e5f6', step: 'content.update:pages', details: { reason: 'scope-timeout', pipeline: 'updatePage' } }
  const technical = [
    { text: t('error.scopeTimeoutPipeline', { pipeline: 'updatePage' }) },
    { text: t('error.scopeTimeoutStep', { step: 'content.update:pages' }) },
    { text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' },
  ]

  it('words an atomic group that ran out of time with its next step, and gives pipeline, step and error id as technical segments', () => {
    expect(failureParts(t, 'error.reason.scopeTimeout.', timeout, { save: true })).toEqual({ message: 'error.reason.scopeTimeout. error.scopeTimeoutSaveHint', technical })
    expect(failureParts(t, 'error.reason.scopeTimeout.', timeout)).toEqual({ message: 'error.reason.scopeTimeout. error.scopeTimeoutHint', technical })
  })

  it('leaves out what the answer does not carry, and asks to report no error id where there is none', () => {
    const trace = { status: 503, details: { reason: 'scope-timeout' } }
    expect(failureParts(t, 'x', trace, { save: true })).toEqual({ message: 'x. error.scopeTimeoutSaveHintNoId' })
    expect(failureParts(t, 'x', { ...trace, step: 'content.remove:pages' }))
      .toEqual({ message: 'x. error.scopeTimeoutHintNoId', technical: [{ text: t('error.scopeTimeoutStep', { step: 'content.remove:pages' }) }] })
    expect(failureParts(t, 'x', { ...trace, requestId: 'a1b2c3d4e5f6' }, { id: false })).toEqual({ message: 'x. error.scopeTimeoutHint' })
  })

  it('keeps a failure without technical segments a plain string for a display, and one line where only a string fits', () => {
    expect(failureDisplay(t, 'x', { ...timeout, step: undefined, requestId: undefined, details: { reason: 'scope-timeout' } })).toBe('x. error.scopeTimeoutHintNoId')
    expect(failureDisplay(t, 'x', timeout)).toEqual({ message: 'x. error.scopeTimeoutHint', technical })
    expect(failureText(t, 'x', timeout)).toBe(`x. error.scopeTimeoutHint ${technical.map((part) => part.text).join(' · ')}`)
  })

  it('keeps the error id of a display apart unless its caller asks for the sentence', () => {
    const trace = { status: 500, requestId: 'a1b2c3d4e5f6' }
    const sentence = t('error.withReference', { message: 'x', reference: id('a1b2c3d4e5f6') })
    expect(failureDisplay(t, 'x', trace)).toEqual({ message: 'x', technical: [{ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }] })
    expect(failureDisplay(t, 'x', trace, { idApart: false })).toBe(sentence)
    expect(failureText(t, 'x', trace)).toBe(sentence)
  })

  it('names no pipeline or step for any other failure, nor for a scope timeout no server answered', () => {
    expect(failureParts(t, 'x', { status: 503, requestId: 'a1b2c3d4e5f6', step: 'content.update:pages', details: { pipeline: 'updatePage' } }))
      .toEqual({ message: t('error.withReference', { message: 'x', reference: id('a1b2c3d4e5f6') }) })
    expect(failureText(t, 'x', { status: 0, reached: false, step: 'content.update:pages', details: { reason: 'scope-timeout', pipeline: 'updatePage' } })).not.toContain('content.update:pages')
  })

  it('gives the error id of a server error or an unanswered request as a technical segment when asked, and keeps a refusal as it was', () => {
    expect(failureParts(t, 'Save failed.', { status: 500, requestId: 'a1b2c3d4e5f6' }, { idApart: true }))
      .toEqual({ message: 'Save failed.', technical: [{ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }] })
    expect(failureParts(t, 'Save failed.', { status: 500 }, { idApart: true })).toEqual({ message: 'Save failed.' })
    expect(failureParts(t, 'Taken.', { status: 409, requestId: 'a1b2c3d4e5f6' }, { idApart: true })).toEqual({ message: 'Taken.' })
    const unreached = failureParts(t, 'Save failed.', { status: 502, reached: false, requestId: 'a1b2c3d4e5f6' }, { idApart: true })
    expect(unreached.technical).toEqual([{ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }])
    expect(unreached.message).not.toContain('a1b2c3d4e5f6')
  })

  it('labels the request id as the error id, else the run id, and has none without either', () => {
    expect(errorIdPart(t, { requestId: 'a1b2c3d4e5f6', runId: 'r-1' })).toEqual({ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' })
    expect(errorIdPart(t, { runId: 'r-1' })).toEqual({ text: segment('r-1'), errorId: 'r-1' })
    expect(errorIdPart(t, {})).toBeUndefined()
  })

  it('keeps what failed in front of the note that the request did not reach the server', () => {
    expect(failureText(t, 'delivery.failed.', { status: 502, requestId: 'f0e1d2c3b4a5', reached: false }))
      .toBe(t('error.withHint', { message: 'delivery.failed', hint: t('error.unreached', { reference: `${id('f0e1d2c3b4a5')}` }) }))
  })

  it('says that the server may still have processed a request whose answer did not come in time', () => {
    expect(failureText(t, '', { status: 504, requestId: 'f0e1d2c3b4a5', reached: false }))
      .toBe(t('error.lateAnswer', { reference: `${id('f0e1d2c3b4a5')}` }))
    expect(failureText(t, '', { status: 0, code: 'TIMEOUT', requestId: '0a0b0c0d0e0f', reached: false }))
      .toBe(t('error.lateAnswer', { reference: id('0a0b0c0d0e0f') }))
  })

  it('says that the request body did not arrive in time on a 408, without claiming that the server never saw it', () => {
    expect(failureText(t, '', { status: 408, code: 'TIMEOUT', requestId: 'f0e1d2c3b4a5', reached: false }))
      .toBe(t('error.notReceived', { reference: `${id('f0e1d2c3b4a5')}` }))
  })

  it('asks to sign in again in another tab when unsaved changes keep the view open after an expired session', () => {
    unsaved.value = true
    try {
      expect(failureText(t, 'editor.deleteFailed — not authenticated', { status: 401, code: 'UNAUTHENTICATED', requestId: 'a1b2c3d4e5f6' }))
        .toBe('error.sessionExpired')
      expect(apiErrorText(t, new ApiError(401, 'not authenticated', 'UNAUTHENTICATED', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }), 'editor.deleteFailed'))
        .toBe('error.sessionExpired')
    } finally {
      unsaved.value = false
    }
  })

  it('names only the expired session, without status or error id, when the view was left for the sign-in page', () => {
    expect(failureText(t, 'list.bulkFailed — not authenticated', { status: 401, code: 'UNAUTHENTICATED', requestId: 'a1b2c3d4e5f6' }))
      .toBe('error.sessionExpiredShort')
  })

  it('reads a 401 that no kestrel answer carried as its message alone', () => {
    expect(failureText(t, 'editor.deleteFailed', { status: 401, code: 'INTERNAL', requestId: 'a1b2c3d4e5f6' }))
      .toBe('editor.deleteFailed')
  })

  it('drops a trailing period of the message in front of the reference', () => {
    expect(failureText(t, 'Save failed.', { status: 500, requestId: 'a1b2c3d4e5f6' }))
      .toBe(t('error.withReference', { message: 'Save failed', reference: `${id('a1b2c3d4e5f6')}` }))
  })

  it('appends the error id to the message of an answered 5xx failure and leaves an answered 404 alone', () => {
    expect(failureText(t, 'conflict', { status: 500, requestId: 'a1b2c3d4e5f6' }))
      .toBe('error.withReference:{"message":"conflict","reference":"error.id:{\\"id\\":\\"a1b2c3d4e5f6\\"}"}')
    expect(failureText(t, 'gone', { status: 404, requestId: 'a1b2c3d4e5f6' })).toBe('gone')
  })

  it.each([400, 403, 404, 409, 413, 415, 422])('reads an answered %i as its message alone, without the HTTP status and the error id', (status) => {
    expect(failureText(t, 'username is taken', { status, requestId: 'a1b2c3d4e5f6', runId: 'run-3', reached: true })).toBe('username is taken')
    expect(failureText(t, 'Username is taken.', { status, requestId: 'a1b2c3d4e5f6' })).toBe('Username is taken.')
  })

  it('falls back to a generic sentence when there is no message', () => {
    expect(failureText(t, '', { status: 409, requestId: 'a1b2c3d4e5f6' })).toBe('error.refused')
    expect(failureText(t, '', { status: 500, requestId: 'a1b2c3d4e5f6' }))
      .toBe('error.withReference:{"message":"error.requestFailed","reference":"error.id:{\\"id\\":\\"a1b2c3d4e5f6\\"}"}')
  })

  it('keeps the reference of a refusal that no server answered', () => {
    expect(failureText(t, 'Request failed', { status: 409, requestId: 'a1b2c3d4e5f6', reached: false }))
      .toBe('error.unreached:{"reference":"error.id:{\\"id\\":\\"a1b2c3d4e5f6\\"}"}')
  })

  it('says that a request without an answer did not reach the server, with the id', () => {
    expect(failureText(t, 'Request failed', { status: 0, requestId: '0a0b0c0d0e0f', reached: false }))
      .toBe('error.unreached:{"reference":"error.noAnswer · error.id:{\\"id\\":\\"0a0b0c0d0e0f\\"}"}')
    expect(failureText(t, 'Request failed', { status: 502, requestId: 'f0e1d2c3b4a5', reached: false }))
      .toBe('error.unreached:{"reference":"error.id:{\\"id\\":\\"f0e1d2c3b4a5\\"}"}')
  })

  it('does not claim that nothing answered when a proxy answered, and leaves no empty reference behind', () => {
    const real = (key: string, params?: Record<string, unknown>) => (key === 'error.unreached' ? `Nicht erreicht (${String(params?.reference)})` : key)
    expect(failureText(real, '', { status: 413, reached: false }, { id: false })).toBe('Nicht erreicht.')
    expect(failureText(real, '', { status: 0, reached: false }, { id: false })).toBe('Nicht erreicht (error.noAnswer).')
  })

  it('falls back to the run id when the request id is unknown, and leaves a bare message alone', () => {
    expect(failureText(t, 'boom', { status: 500, runId: 'run-3' })).toBe('error.withReference:{"message":"boom","reference":"error.id:{\\"id\\":\\"run-3\\"}"}')
    expect(failureText(t, 'boom', {})).toBe('boom')
    expect(failureText(t, 'boom', { status: 404 })).toBe('boom')
    expect(failureText(t, '', { status: 500 })).toBe('error.requestFailed')
  })
})

describe('serverDetail', () => {
  it('drops the module prefix kestrel puts in front of a message, with or without a scope', () => {
    expect(serverDetail('authn/multi: current password is wrong')).toBe('current password is wrong')
    expect(serverDetail('redirects: no automatic redirect at /alt')).toBe('no automatic redirect at /alt')
    expect(serverDetail('images: size "thumb" has no variants')).toBe('size "thumb" has no variants')
    expect(serverDetail('media-default: storage is read-only')).toBe('storage is read-only')
  })

  it('keeps a message without such a prefix, and a colon that is part of the text', () => {
    expect(serverDetail('disk full')).toBe('disk full')
    expect(serverDetail('Timeout: 30s')).toBe('Timeout: 30s')
    expect(serverDetail('pages.title: must be a string')).toBe('pages.title: must be a string')
    expect(serverDetail('at 10:30 the job stopped')).toBe('at 10:30 the job stopped')
  })
})

describe('answeredMessage', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('puts the translated lead in front of the message of the answer without its module prefix', () => {
    expect(answeredMessage(t, { message: 'migrations: apply is running', reached: true }, 'Applying failed.'))
      .toBe(t('error.detail', { lead: 'Applying failed', detail: 'apply is running' }))
  })

  it('drops a trailing colon of the lead', () => {
    expect(answeredMessage(t, { message: 'disk full' }, 'The status could not be loaded:'))
      .toBe(t('error.detail', { lead: 'The status could not be loaded', detail: 'disk full' }))
  })

  it('takes the lead alone when the answer carries no message or no server answered', () => {
    expect(answeredMessage(t, { message: '', reached: true }, 'Saving failed.')).toBe('Saving failed.')
    expect(answeredMessage(t, { message: 'Request failed', reached: false }, 'Saving failed.')).toBe('Saving failed.')
  })

  it('takes the message alone without a lead', () => {
    expect(answeredMessage(t, { message: 'users: name taken' }, '')).toBe('name taken')
  })

  it('words a reason the catalog knows instead of the server message, as a sentence of its own after the lead', () => {
    expect(answeredMessage(t, { message: 'persistence-sqlite: query took longer than the scope allows', details: { reason: 'scope-timeout' } }, 'Saving failed.'))
      .toBe(t('error.leadReason', { lead: 'Saving failed', reason: 'error.reason.scopeTimeout' }))
    expect(answeredMessage(t, { details: { reason: 'scope-timeout' } }, '')).toBe('error.reason.scopeTimeout')
  })

  it('keeps the server message for an unknown reason, a missing reason and a sentence as reason', () => {
    for (const details of [{ reason: 'something-else' }, {}, { reason: 'constructor' }, { reason: 'a whole sentence the server wrote' }]) {
      expect(answeredMessage(t, { message: 'users: name taken', details }, 'Saving failed.'))
        .toBe(t('error.detail', { lead: 'Saving failed', detail: 'name taken' }))
    }
    expect(answeredMessage(t, { message: 'users: name taken' }, 'Saving failed.')).toBe(t('error.detail', { lead: 'Saving failed', detail: 'name taken' }))
  })

  it('puts no reason text where no server answered', () => {
    expect(answeredMessage(t, { message: 'Request failed', reached: false, details: { reason: 'scope-timeout' } }, 'Saving failed.')).toBe('Saving failed.')
  })

  it('words a known reason with a key both catalogs carry', () => {
    const keys: string[] = []
    answeredMessage((key) => { keys.push(key); return key }, { message: 'persistence-sqlite: timed out', details: { reason: 'scope-timeout' } }, 'Saving failed.')
    const reasonKeys = keys.filter((key) => key.startsWith('error.reason.'))
    expect(reasonKeys).toEqual(['error.reason.scopeTimeout'])
    for (const key of reasonKeys) {
      expect(catalogEntry('en', key)).toBeTypeOf('string')
      expect(catalogEntry('de', key)).toBeTypeOf('string')
    }
  })
})

describe('apiErrorDisplay', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('gives the error id of a server error as a technical segment, and a refusal without one', () => {
    const failed = new ApiError(500, 'boom', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' })
    expect(apiErrorDisplay(t, failed, 'Changing failed.')).toEqual({ message: 'Changing failed.', technical: [{ text: t('error.idSegment', { id: 'a1b2c3d4e5f6' }), errorId: 'a1b2c3d4e5f6' }] })
    expect(apiErrorDisplay(t, new ApiError(403, '', 'FORBIDDEN', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }), 'Changing failed.')).toBe(t('error.detail', { lead: 'Changing failed', detail: 'error.status.403' }))
  })
})

describe('apiErrorText', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const reference = (id: string) => t('error.id', { id })

  it('names what failed and the error id of an unexpected failure, without the English text of the server', () => {
    const err = new ApiError(500, 'authn/multi: current password is wrong', 'INTERNAL', false, undefined, undefined, undefined, { requestId: '3f9a2c7b1e04' })
    expect(apiErrorText(t, err, 'account.password.failed'))
      .toBe(t('error.withReference', { message: 'account.password.failed', reference: reference('3f9a2c7b1e04') }))
  })

  it('names what failed and the message of an answered refusal, without the HTTP status and the error id', () => {
    const err = new ApiError(400, 'authn/multi: current password is wrong', 'VALIDATION', false, undefined, undefined, undefined, { requestId: '3f9a2c7b1e04' })
    expect(apiErrorText(t, err, 'account.password.failed'))
      .toBe(t('error.detail', { lead: 'account.password.failed', detail: 'current password is wrong' }))
  })

  it('takes the lead in front of the reference when the answer carries no message', () => {
    const err = new ApiError(500, '', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' })
    expect(apiErrorText(t, err, 'list.loadError')).toBe(t('error.withReference', { message: 'list.loadError', reference: reference('a1b2c3d4e5f6') }))
  })

  it('puts the lead in front of the message of an error that no request threw', () => {
    expect(apiErrorText(t, new Error('boom'), 'list.loadError')).toBe(t('error.detail', { lead: 'list.loadError', detail: 'boom' }))
  })

  it('keeps the lead in front of the note with the status and the id when the request did not reach the server', () => {
    const err = new ApiError(502, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'f0e1d2c3b4a5', reached: false })
    expect(apiErrorText(t, err, 'list.loadError.'))
      .toBe(t('error.withHint', { message: 'list.loadError', hint: t('error.unreached', { reference: reference('f0e1d2c3b4a5') }) }))
  })

  it('shows the translated text of a host server refusal, without its status and error id, instead of the text the fetch error was built with', () => {
    const fetchError = { status: 403, data: { error: true, statusCode: 403, statusMessage: 'Forbidden' }, message: '[PATCH] "/api/pages/p1": 403 Forbidden', options: { headers: new Headers({ 'x-request-id': 'a1b2c3d4e5f6' }) }, response: { headers: new Headers() } }
    expect(apiErrorText(t, fetchError, 'editor.saveFailed')).toBe(t('error.detail', { lead: 'editor.saveFailed', detail: 'error.status.403' }))
  })

  it.each([[401, 'error.status.401'], [403, 'error.status.403'], [404, 'error.status.404'], [413, 'error.status.413'], [415, 'error.status.415'], [429, 'error.status.429']])('puts the sentence of the catalog for a %i in place of the English text of the server', (status, key) => {
    expect(answeredMessage(t, { status, message: 'forbidden: nope', reached: true }, 'lead')).toBe(t('error.detail', { lead: 'lead', detail: key }))
  })

  it('counts the records that refer to the target of a 409 instead of quoting their ids', () => {
    expect(answeredMessage(t, { status: 409, message: 'x', reached: true, details: { referrers: [{ type: 'pages', id: 'p2', fields: ['body'] }, { type: 'pages', id: 'p2', fields: ['seo'] }] } }, 'lead'))
      .toBe(t('error.detail', { lead: 'lead', detail: t('error.referenced_one', { n: 1 }) }))
    expect(answeredMessage(t, { status: 409, message: 'x', reached: true, details: { referrers: [{ type: 'pages', id: 'p2', fields: ['body'] }, { type: 'pages', id: 'p3', fields: ['body'] }] } }, 'lead'))
      .toBe(t('error.detail', { lead: 'lead', detail: t('error.referenced_other', { n: 2 }) }))
  })

  it('keeps the server text of a 409 and of a validation answer, but not a bare status phrase', () => {
    expect(answeredMessage(t, { status: 409, message: 'slug already used', reached: true }, 'lead')).toBe(t('error.detail', { lead: 'lead', detail: 'slug already used' }))
    expect(answeredMessage(t, { status: 422, message: 'title too long', reached: true }, 'lead')).toBe(t('error.detail', { lead: 'lead', detail: 'title too long' }))
    expect(answeredMessage(t, { status: 400, message: 'Bad Request', reached: true }, 'lead')).toBe('lead')
    expect(answeredMessage(t, { status: 500, message: 'boom', reached: true }, 'lead')).toBe('lead')
  })
})

describe('a sentence about a request that did not reach the server, apart from its error id', () => {
  const unreached = 'The request did not reach the server or was refused in front of it'

  it.each(['en', 'de'] as const)('closes with a full stop in %s when nothing stands in brackets after it', (lang) => {
    const parts = failureParts(catalogTranslate(lang), '', { status: 502, requestId: 'a1b2c3d4e5f6', reached: false }, { idApart: true })
    expect(parts.message.endsWith('.')).toBe(true)
    expect(parts.message).not.toContain('(')
    expect(parts.technical?.[0]?.errorId).toBe('a1b2c3d4e5f6')
  })

  it('closes after the note in brackets that nothing answered', () => {
    const parts = failureParts(catalogTranslate('en'), '', { status: 0, requestId: 'a1b2c3d4e5f6', reached: false }, { idApart: true })
    expect(parts.message).toBe(`${unreached} (no answer).`)
  })

  it('closes when the id is shown elsewhere and no reference is left', () => {
    expect(failureText(catalogTranslate('en'), 'Saving failed.', { status: 502, requestId: 'a1b2c3d4e5f6', reached: false }, { id: false })).toBe(`Saving failed. ${unreached}.`)
  })
})

describe('a step the server refuses for the fields of one language', () => {
  it('names that language, which the refusal carries one level further down', () => {
    const error = new ApiError(409, 'blocked', 'CONFLICT', false, undefined, undefined, { reason: 'blocked', code: 'incomplete', details: { locale: 'de' } })
    expect(apiErrorText(catalogTranslate('en'), error, '')).toContain('DE')
  })
})
