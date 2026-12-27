import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { catalogEntry, catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import * as apiFailureModule from './api-failure'
import {
  answeredMessage,
  apiErrorDisplay,
  errorIdPart,
  failureDisplay,
  failureParts,
  failureText,
  retryableMessage,
  serverDetail,
  withDetail,
  withServerText,
} from './api-failure'
import { plainText, messageOf } from './display-text'
import { versionHidden } from './save-conflict'

const catalogs = { de, en }
const unsaved = vi.hoisted(() => ({ value: false }))

vi.mock('../composables/useUnsavedGuard', () => ({ hasUnsavedChanges: () => unsaved.value }))

const admin = vi.hoisted(() => ({ value: false }))

vi.mock('./reason-text', async (original) => ({
  ...(await original<typeof import('./reason-text')>()),
  seesServerDetail: () => admin.value,
}))

const serverError = (lead: string) =>
  `error.detail:${JSON.stringify({ lead: lead.replace(/[.:]$/, ''), detail: 'reason.serverError' })}`

describe('api-failure.ts exports', () => {
  it('never exports mediaFileUrl, which would build a download URL without the downloadMedia capability', () => {
    expect('mediaFileUrl' in apiFailureModule).toBe(false)
  })
})

describe('a notice that leads to places', () => {
  const t = (key: string) => key
  const places = [{ label: 'Title', pointer: '/title' }]
  const notice = { message: 'Fields: Title.', places }

  it('keeps them where the text of the server is set apart and where the failure is referenced', () => {
    expect(withServerText(t, notice, 'raw')).toMatchObject({ places })
    expect(failureDisplay(t, notice, { status: 400, code: 'VALIDATION' })).toMatchObject({ places })
    expect(failureDisplay(t, notice, { status: 500, code: 'INTERNAL', requestId: 'a1b2' })).toMatchObject({ places })
  })
})

describe('withDetail', () => {
  it.each([
    ['Saving failed.', 'Saving failed. The entry is gone.'],
    ['Saving failed', 'Saving failed. The entry is gone.'],
    ['The status could not be loaded:', 'The status could not be loaded. The entry is gone.'],
    ['Restore “Home”?', 'Restore “Home”? The entry is gone.'],
    ['', 'The entry is gone.'],
  ])('says what failed and why in two sentences: %j', (lead, said) => {
    for (const lang of ['de', 'en'] as const)
      expect(withDetail(catalogTranslate(lang), lead, 'The entry is gone.')).toBe(said)
  })

  it('takes only causes that stand as a sentence after the lead', () => {
    const causes =
      /^(error\.(status|referenced|removalBlocked|reason)|reason\.(site|content|workflow|media)|languageRefusal|account\.write|redirects\.reason|workflow\.blocked|revisions\.pathClaimed)/
    for (const lang of ['de', 'en'] as const) {
      const said = Object.entries(catalogs[lang]).filter(([key]) => causes.test(key) && !/fix$/i.test(key))
      expect(said.length).toBeGreaterThan(40)
      expect(said.filter(([, text]) => !/^["„“{\p{Lu}\d]/u.test(text)).map(([key]) => key)).toEqual([])
    }
  })
})

describe('retryableMessage', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('names the Retry-After seconds when the body carries them', () => {
    expect(retryableMessage(t, { retryAfterSeconds: 12 })).toEqual({
      message: 'editor.retryable',
      fix: 'editor.retryableIn:{"seconds":12}',
    })
  })

  it('falls back to the plain message without them', () => {
    expect(retryableMessage(t, undefined)).toEqual({ message: 'editor.retryable', fix: 'editor.retryable.fix' })
    expect(retryableMessage(t, { retryAfterSeconds: 0 })).toEqual({
      message: 'editor.retryable',
      fix: 'editor.retryable.fix',
    })
  })

  it('says that the server was busy with other requests, after what failed and with the fix apart', () => {
    const details = { reason: 'body-budget', retryAfterSeconds: 5 }
    const cause = 'reason.server.body-budget:{"reason":"body-budget"}'
    const fix = 'reason.server.body-budget.fix'
    expect(retryableMessage(t, details, 'editor.saveFailed')).toEqual({
      message: `error.detail:${JSON.stringify({ lead: 'editor.saveFailed', detail: cause })}`,
      fix,
    })
    expect(retryableMessage(t, details)).toEqual({ message: cause, fix })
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

  const timeout = {
    status: 503,
    requestId: 'a1b2c3d4e5f6',
    step: 'content.update:pages',
    details: { reason: 'scope-timeout', pipeline: 'updatePage' },
  }
  const technical = [
    { text: t('error.scopeTimeoutPipeline', { pipeline: 'updatePage' }) },
    { text: t('error.scopeTimeoutStep', { step: 'content.update:pages' }) },
    { text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' },
  ]

  it('words an atomic group that ran out of time with its next step, and gives pipeline, step and error id as technical segments', () => {
    expect(failureParts(t, 'error.reason.scopeTimeout.', timeout, { save: true })).toEqual({
      message: 'error.reason.scopeTimeout. error.scopeTimeoutKept',
      fix: 'error.scopeTimeoutSaveFix',
      technical,
    })
    expect(failureParts(t, 'error.reason.scopeTimeout.', timeout)).toEqual({
      message: 'error.reason.scopeTimeout.',
      fix: 'error.scopeTimeoutFix',
      technical,
    })
  })

  it('leaves out what the answer does not carry, and asks to report no error id where there is none', () => {
    const trace = { status: 503, details: { reason: 'scope-timeout' } }
    expect(failureParts(t, 'x', trace, { save: true })).toEqual({
      message: 'x. error.scopeTimeoutKept',
      fix: 'error.scopeTimeoutSaveFixNoId',
    })
    expect(failureParts(t, 'x', { ...trace, step: 'content.remove:pages' })).toEqual({
      message: 'x.',
      fix: 'error.scopeTimeoutFixNoId',
      technical: [{ text: t('error.scopeTimeoutStep', { step: 'content.remove:pages' }) }],
    })
    expect(failureParts(t, 'x', { ...trace, requestId: 'a1b2c3d4e5f6' }, { id: false })).toEqual({
      message: 'x.',
      fix: 'error.scopeTimeoutFix',
    })
  })

  it('keeps a failure without technical segments a plain string for a display, and one line where only a string fits', () => {
    expect(
      failureDisplay(t, 'x', {
        ...timeout,
        step: undefined,
        requestId: undefined,
        details: { reason: 'scope-timeout' },
      }),
    ).toEqual({ message: 'x.', fix: 'error.scopeTimeoutFixNoId' })
    expect(failureDisplay(t, 'x', timeout)).toEqual({ message: 'x.', fix: 'error.scopeTimeoutFix', technical })
    expect(failureText(t, 'x', timeout)).toBe(
      `x. error.scopeTimeoutFix ${technical.map((part) => part.text).join(' · ')}`,
    )
  })

  it('keeps the error id of a display apart unless its caller asks for the sentence', () => {
    const trace = { status: 500, requestId: 'a1b2c3d4e5f6' }
    const sentence = t('error.withReference', {
      message: serverError('x').replace(/\.$/, ''),
      reference: id('a1b2c3d4e5f6'),
    })
    expect(failureDisplay(t, 'x', trace)).toEqual({
      message: serverError('x'),
      fix: 'reason.details.editor',
      technical: [{ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }],
    })
    expect(failureDisplay(t, 'x', trace, { idApart: false })).toEqual({
      message: sentence,
      fix: 'reason.details.editor',
    })
    expect(failureText(t, 'x', trace)).toBe(`${sentence} reason.details.editor`)
  })

  it('names no pipeline or step for any other failure, nor for a scope timeout no server answered', () => {
    expect(
      failureParts(t, 'x', {
        status: 503,
        requestId: 'a1b2c3d4e5f6',
        step: 'content.update:pages',
        details: { pipeline: 'updatePage' },
      }),
    ).toEqual({
      message: t('error.withReference', { message: serverError('x'), reference: id('a1b2c3d4e5f6') }),
      fix: 'reason.details.editor',
    })
    expect(
      failureText(t, 'x', {
        status: 0,
        reached: false,
        step: 'content.update:pages',
        details: { reason: 'scope-timeout', pipeline: 'updatePage' },
      }),
    ).not.toContain('content.update:pages')
  })

  it('gives the error id of a server error or an unanswered request as a technical segment when asked, and keeps a refusal as it was', () => {
    expect(failureParts(t, 'Save failed.', { status: 500, requestId: 'a1b2c3d4e5f6' }, { idApart: true })).toEqual({
      message: serverError('Save failed.'),
      fix: 'reason.details.editor',
      technical: [{ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }],
    })
    expect(failureParts(t, 'Save failed.', { status: 500 }, { idApart: true })).toEqual({
      message: serverError('Save failed.'),
      fix: 'reason.details.editor',
    })
    expect(failureParts(t, 'Taken.', { status: 409, requestId: 'a1b2c3d4e5f6' }, { idApart: true })).toEqual({
      message: 'Taken.',
    })
    const unreached = failureParts(
      t,
      'Save failed.',
      { status: 502, reached: false, requestId: 'a1b2c3d4e5f6' },
      { idApart: true },
    )
    expect(unreached.technical).toEqual([{ text: segment('a1b2c3d4e5f6'), errorId: 'a1b2c3d4e5f6' }])
    expect(unreached.message).not.toContain('a1b2c3d4e5f6')
  })

  it('labels the request id as the error id, else the run id, and has none without either', () => {
    expect(errorIdPart(t, { requestId: 'a1b2c3d4e5f6', runId: 'r-1' })).toEqual({
      text: segment('a1b2c3d4e5f6'),
      errorId: 'a1b2c3d4e5f6',
    })
    expect(errorIdPart(t, { runId: 'r-1' })).toEqual({ text: segment('r-1'), errorId: 'r-1' })
    expect(errorIdPart(t, {})).toBeUndefined()
  })

  it('keeps what failed in front of the cause of a request without an answer', () => {
    expect(failureText(t, 'delivery.failed.', { status: 502, requestId: 'f0e1d2c3b4a5', reached: false })).toBe(
      `${t('error.withReference', { message: t('error.detail', { lead: 'delivery.failed', detail: 'error.unavailable' }), reference: id('f0e1d2c3b4a5') })} error.unavailable.fix`,
    )
  })

  it('says that the request body did not arrive in time on a 408', () => {
    expect(failureText(t, '', { status: 408, code: 'TIMEOUT', reached: false })).toBe(
      'error.notReceived error.unreached.fix',
    )
  })

  it('asks to sign in again in another tab when unsaved changes keep the view open after an expired session', () => {
    unsaved.value = true
    try {
      expect(
        failureText(t, 'editor.deleteFailed — not authenticated', {
          status: 401,
          code: 'UNAUTHENTICATED',
          requestId: 'a1b2c3d4e5f6',
        }),
      ).toBe('error.sessionExpired error.sessionExpired.fix')
      expect(
        apiErrorDisplay(
          t,
          new ApiError(401, 'not authenticated', 'UNAUTHENTICATED', false, undefined, undefined, undefined, {
            requestId: 'a1b2c3d4e5f6',
          }),
          'editor.deleteFailed',
        ),
      ).toEqual({ message: 'error.sessionExpired', fix: 'error.sessionExpired.fix' })
    } finally {
      unsaved.value = false
    }
  })

  it('names only the expired session, without status or error id, when the view was left for the sign-in page', () => {
    expect(
      failureText(t, 'list.bulkFailed — not authenticated', {
        status: 401,
        code: 'UNAUTHENTICATED',
        requestId: 'a1b2c3d4e5f6',
      }),
    ).toBe('error.sessionExpiredShort')
  })

  it('reads a 401 that no kestrel answer carried as its message alone', () => {
    expect(failureText(t, 'editor.deleteFailed', { status: 401, code: 'INTERNAL', requestId: 'a1b2c3d4e5f6' })).toBe(
      'editor.deleteFailed',
    )
  })

  it('drops a trailing period of the message in front of the reference', () => {
    expect(failureText(t, 'Save failed.', { status: 500, requestId: 'a1b2c3d4e5f6' })).toBe(
      `${t('error.withReference', { message: serverError('Save failed.'), reference: id('a1b2c3d4e5f6') })} reason.details.editor`,
    )
  })

  it('appends the error id to the message of an answered 5xx failure and leaves an answered 404 alone', () => {
    expect(failureText(t, 'conflict', { status: 500, requestId: 'a1b2c3d4e5f6' })).toBe(
      `${t('error.withReference', { message: serverError('conflict'), reference: id('a1b2c3d4e5f6') })} reason.details.editor`,
    )
    expect(failureText(t, 'gone', { status: 404, requestId: 'a1b2c3d4e5f6' })).toBe('gone')
  })

  it.each([400, 403, 404, 409, 413, 415, 422])(
    'reads an answered %i as its message alone, without the HTTP status and the error id',
    (status) => {
      expect(
        failureText(t, 'username is taken', { status, requestId: 'a1b2c3d4e5f6', runId: 'run-3', reached: true }),
      ).toBe('username is taken')
      expect(failureText(t, 'Username is taken.', { status, requestId: 'a1b2c3d4e5f6' })).toBe('Username is taken.')
    },
  )

  it('falls back to a generic sentence when there is no message', () => {
    expect(failureText(t, '', { status: 409, requestId: 'a1b2c3d4e5f6' })).toBe('error.refused')
    expect(failureText(t, '', { status: 500, requestId: 'a1b2c3d4e5f6' })).toBe(
      `${t('error.withReference', { message: serverError('error.requestFailed'), reference: id('a1b2c3d4e5f6') })} reason.details.editor`,
    )
  })

  it('keeps the id of a request no server answered', () => {
    expect(failureText(t, 'Request failed', { status: 0, requestId: '0a0b0c0d0e0f', reached: false })).toBe(
      'error.withReference:{"message":"error.unreached","reference":"error.id:{\\"id\\":\\"0a0b0c0d0e0f\\"}"} error.unreached.fix',
    )
  })

  it('says of a body a proxy found too large that it is too large, not that nothing answered', () => {
    expect(failureText(t, '', { status: 413, reached: false }, { id: false })).toBe(
      'error.status.413 error.tooLargeInFront.fix',
    )
  })

  it('falls back to the run id when the request id is unknown, and leaves a bare message alone', () => {
    expect(failureText(t, 'boom', { status: 500, runId: 'run-3' })).toBe(
      `${t('error.withReference', { message: serverError('boom'), reference: id('run-3') })} reason.details.editor`,
    )
    expect(failureText(t, 'boom', {})).toBe('boom')
    expect(failureText(t, 'boom', { status: 404 })).toBe('boom')
    expect(failureText(t, '', { status: 500 })).toBe(`${serverError('error.requestFailed')} reason.details.editor`)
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
  const asks = (message: string) => ({ message, fix: 'reason.details.editor', unworded: 'all' })

  it('leaves the message of the answer out of the translated lead', () => {
    expect(answeredMessage(t, { message: 'migrations: apply is running', reached: true }, 'Applying failed.')).toEqual(
      asks('Applying failed.'),
    )
  })

  it('ends a lead that had a trailing colon', () => {
    expect(answeredMessage(t, { message: 'disk full' }, 'The status could not be loaded:')).toEqual(
      asks('The status could not be loaded.'),
    )
  })

  it('takes the lead alone when the answer carries no message or no server answered', () => {
    expect(answeredMessage(t, { message: '', reached: true }, 'Saving failed.')).toBe('Saving failed.')
    expect(answeredMessage(t, { message: 'Request failed', reached: false }, 'Saving failed.')).toBe('Saving failed.')
  })

  it('says that the cause is unknown where there is no lead', () => {
    expect(answeredMessage(t, { message: 'users: name taken' }, '')).toEqual(asks('reason.unknownCause'))
  })

  it('words a reason the catalog knows instead of the server message, as a sentence of its own after the lead', () => {
    expect(
      answeredMessage(
        t,
        {
          message: 'persistence-sqlite: query took longer than the scope allows',
          details: { reason: 'scope-timeout' },
        },
        'Saving failed.',
      ),
    ).toBe(t('error.detail', { lead: 'Saving failed', detail: 'error.reason.scopeTimeout' }))
    expect(answeredMessage(t, { details: { reason: 'scope-timeout' } }, '')).toBe('error.reason.scopeTimeout')
  })

  it('words nothing for an unknown reason, a missing reason and a sentence as reason', () => {
    for (const details of [
      { reason: 'something-else' },
      {},
      { reason: 'constructor' },
      { reason: 'a whole sentence the server wrote' },
    ]) {
      expect(answeredMessage(t, { message: 'users: name taken', details }, 'Saving failed.')).toEqual(
        asks('Saving failed.'),
      )
    }
    expect(answeredMessage(t, { message: 'users: name taken' }, 'Saving failed.')).toEqual(asks('Saving failed.'))
  })

  it('puts no reason text where no server answered', () => {
    expect(
      answeredMessage(
        t,
        { message: 'Request failed', reached: false, details: { reason: 'scope-timeout' } },
        'Saving failed.',
      ),
    ).toBe('Saving failed.')
  })

  it('words a known reason with a key both catalogs carry', () => {
    const keys: string[] = []
    answeredMessage(
      (key) => {
        keys.push(key)
        return key
      },
      { message: 'persistence-sqlite: timed out', details: { reason: 'scope-timeout' } },
      'Saving failed.',
    )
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
    const failed = new ApiError(500, 'boom', 'INTERNAL', false, undefined, undefined, undefined, {
      requestId: 'a1b2c3d4e5f6',
    })
    expect(apiErrorDisplay(t, failed, 'Changing failed.')).toEqual({
      message: serverError('Changing failed.'),
      fix: 'reason.details.editor',
      technical: [{ text: t('error.idSegment', { id: 'a1b2c3d4e5f6' }), errorId: 'a1b2c3d4e5f6' }],
    })
    expect(
      apiErrorDisplay(
        t,
        new ApiError(403, '', 'FORBIDDEN', false, undefined, undefined, undefined, { requestId: 'a1b2c3d4e5f6' }),
        'Changing failed.',
      ),
    ).toBe(t('error.detail', { lead: 'Changing failed', detail: 'error.status.403' }))
  })
})

describe('answeredMessage', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('says whom to ask after the lead for an error that no request threw', () => {
    expect(apiErrorDisplay(t, new Error('boom'), 'list.loadError')).toEqual({
      message: 'list.loadError',
      fix: 'reason.details.editor',
      unworded: 'all',
    })
  })

  it('keeps the lead in front of the cause when no server answered', () => {
    const err = new ApiError(502, 'Request failed', 'INTERNAL', false, undefined, undefined, undefined, {
      requestId: 'f0e1d2c3b4a5',
      reached: false,
    })
    expect(plainText(apiErrorDisplay(t, err, 'list.loadError.'))).toContain(
      t('error.detail', { lead: 'list.loadError', detail: 'error.unavailable' }),
    )
  })

  it('shows the translated text of a host server refusal, without its status and error id, instead of the text the fetch error was built with', () => {
    const fetchError = {
      status: 403,
      data: { error: true, statusCode: 403, statusMessage: 'Forbidden' },
      message: '[PATCH] "/api/pages/p1": 403 Forbidden',
      options: { headers: new Headers({ 'x-request-id': 'a1b2c3d4e5f6' }) },
      response: { headers: new Headers() },
    }
    expect(apiErrorDisplay(t, fetchError, 'editor.saveFailed')).toBe(
      t('error.detail', { lead: 'editor.saveFailed', detail: 'error.status.403' }),
    )
  })

  it.each([
    [401, 'error.status.401'],
    [403, 'error.status.403'],
    [404, 'error.status.404'],
    [413, 'error.status.413'],
    [415, 'error.status.415'],
    [429, 'error.status.429'],
  ])('puts the sentence of the catalog for a %i in place of the English text of the server', (status, key) => {
    expect(answeredMessage(t, { status, message: 'forbidden: nope', reached: true }, 'lead')).toEqual(
      status === 429
        ? { message: t('error.detail', { lead: 'lead', detail: key }), fix: 'error.status.429.fix' }
        : t('error.detail', { lead: 'lead', detail: key }),
    )
  })

  it('counts the records that refer to the target of a 409 instead of quoting their ids', () => {
    expect(
      answeredMessage(
        t,
        {
          status: 409,
          message: 'x',
          reached: true,
          details: {
            referrers: [
              { type: 'pages', id: 'p2', fields: ['body'] },
              { type: 'pages', id: 'p2', fields: ['seo'] },
            ],
          },
        },
        'lead',
      ),
    ).toBe(t('error.detail', { lead: 'lead', detail: t('error.referenced_one', { n: 1 }) }))
    expect(
      answeredMessage(
        t,
        {
          status: 409,
          message: 'x',
          reached: true,
          details: {
            referrers: [
              { type: 'pages', id: 'p2', fields: ['body'] },
              { type: 'pages', id: 'p3', fields: ['body'] },
            ],
          },
        },
        'lead',
      ),
    ).toBe(t('error.detail', { lead: 'lead', detail: t('error.referenced_other', { n: 2 }) }))
  })

  it('drops the server text of a validation answer that only names a field, and a bare status phrase', () => {
    expect(answeredMessage(t, { status: 409, message: 'slug already used', reached: true }, 'lead')).toEqual({
      message: 'lead',
      fix: 'reason.details.editor',
      unworded: 'all',
    })
    expect(
      answeredMessage(
        t,
        { status: 422, message: 'title too long', reached: true, details: { field: 'title' } },
        'lead',
      ),
    ).toEqual({ message: 'lead', fix: 'reason.details.editor', unworded: 'all' })
    expect(answeredMessage(t, { status: 400, message: 'Bad Request', reached: true }, 'lead')).toEqual({
      message: 'lead',
      unworded: 'all',
    })
    expect(answeredMessage(t, { status: 500, message: 'boom', reached: true }, 'lead')).toEqual({
      message: serverError('lead'),
      fix: 'reason.details.editor',
    })
  })
})

describe('a step the server refuses for the fields of one language', () => {
  it('names that language, which the refusal carries one level further down', () => {
    const error = new ApiError(409, 'blocked', 'CONFLICT', false, undefined, undefined, {
      reason: 'blocked',
      code: 'incomplete',
      details: { locale: 'de' },
    })
    expect(messageOf(answeredMessage(catalogTranslate('en'), error, ''))).toContain('DE')
  })

  it('says who can fill in an empty required field the account does not see', () => {
    const error = new ApiError(409, 'blocked', 'CONFLICT', false, undefined, undefined, {
      reason: 'blocked',
      code: 'incomplete',
      details: { reason: 'kept-required', gaps: [], total: 0 },
    })
    expect(answeredMessage(catalogTranslate('en'), error, '')).toMatchObject({
      message: en['workflow.blocked.kept-required'],
      fix: en['workflow.blocked.kept-required.fix'],
    })
  })
})

describe('a write left unsent because the account does not see when the record was last changed', () => {
  it('names the cause after the lead, and the field to grant only to who manages the system', () => {
    const t = catalogTranslate('en')
    expect(answeredMessage(t, versionHidden, 'Not saved.')).toEqual({
      message: `Not saved. ${en['error.versionHidden']}`,
      fix: en['error.versionHidden.fix'],
    })
    for (const trace of [versionHidden, { ...versionHidden, write: true }])
      expect(failureDisplay(t, answeredMessage(t, versionHidden, ''), trace)).toEqual({
        message: en['error.versionHidden'],
        fix: en['error.versionHidden.fix'],
      })
    admin.value = true
    onTestFinished(() => {
      admin.value = false
    })
    expect(answeredMessage(t, versionHidden, '')).toMatchObject({ fix: en['error.versionHidden.fixManager'] })
  })
})

describe('a write the server refuses because a language cannot go live', () => {
  it('names the language after the lead, with what to do apart, whatever the action', () => {
    const error = new ApiError(400, 'server text', 'VALIDATION', false, undefined, 'site.indexPath:pages', {
      fields: [{ field: 'slug', message: 'server text', reason: 'ownSlugMissing', locale: 'de' }],
    })
    expect(answeredMessage(catalogTranslate('en'), error, 'Copying failed.')).toEqual({
      message: 'Copying failed. The address is missing in DE.',
      fix: 'Enter the address in DE.',
    })
    expect(answeredMessage(catalogTranslate('en'), error, '')).toEqual({
      message: 'The address is missing in DE.',
      fix: 'Enter the address in DE.',
    })
  })
})

describe('an answer the admin has no words for', () => {
  const refused = (details?: Record<string, unknown>, step?: string) =>
    new ApiError(
      400,
      'content/default: the stored revision cannot be read back',
      'VALIDATION',
      false,
      'run-7',
      step,
      details,
    )

  it('keeps the error id of a refusal without words, and drops it from a worded one', () => {
    expect(apiErrorDisplay(catalogTranslate('de'), refused(), 'Speichern fehlgeschlagen.')).toEqual({
      message: 'Speichern fehlgeschlagen.',
      fix: 'Ein Administrator kann das prüfen.',
      technical: [{ text: catalogTranslate('de')('error.idSegment', { id: 'run-7' }), errorId: 'run-7' }],
      unworded: 'all',
    })
    expect(
      apiErrorDisplay(
        catalogTranslate('de'),
        new ApiError(403, 'x', 'FORBIDDEN', false, 'run-7'),
        'Speichern fehlgeschlagen.',
      ),
    ).toBeTypeOf('string')
  })

  it('names the block for a problem whose path starts with a block position', () => {
    const text = plainText(
      answeredMessage(
        catalogTranslate('de'),
        refused({ problems: [{ path: '/0/props/heading', message: 'must be string' }] }, 'validate.check:pages.body'),
        'Fehler.',
      ),
    )
    expect(text).toContain('Block (Position 1) › Heading: ')
    expect(text).not.toContain('0: ')
  })

  it('takes a field the caller does not know as one without words', () => {
    const text = plainText(
      answeredMessage(
        catalogTranslate('de'),
        refused({ problems: [{ path: '/internalKey', message: 'must be string' }] }),
        'Fehler.',
        { field: () => undefined },
      ),
    )
    expect(text).not.toContain('Internal Key')
    expect(text).toContain('Ein Administrator kann das prüfen.')
  })

  it('names the mounted collection of a refused removal, without saying a second time that nothing was deleted', () => {
    const error = new ApiError(409, 'blocked', 'CONFLICT', false, undefined, undefined, {
      children: [],
      mounted: ['blog'],
    })
    const text = plainText(
      answeredMessage(catalogTranslate('de'), error, '„A“ konnte nicht gelöscht werden.', { collection: () => 'Blog' }),
    )
    expect(text).toContain('Der Seite ist die Sammlung „Blog“ zugeordnet.')
    expect(text).not.toContain('Sie wurde nicht gelöscht')
  })
})

describe('a refusal that names things line by line', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
  const refusal = { status: 409, code: 'CONFLICT', reached: true, requestId: 'a1b2c3d4e5f6' }

  it('keeps the lines, and puts no sentence in front of them where none was given', () => {
    expect(failureDisplay(t, { message: '', lines: ['Title: required.'] }, refusal)).toEqual({
      message: '',
      lines: ['Title: required.'],
    })
  })
})

describe('a request the server did not answer', () => {
  const t = catalogTranslate('en')
  const silent = { status: 0, reached: false, requestId: 'a1b2c3d4e5f6' }
  const cause = en['error.unreached']
  const unknown = `${en['error.unreached']} ${en['error.outcomeUnknown']}`
  const segment = { text: t('error.idSegment', { id: 'a1b2c3d4e5f6' }), errorId: 'a1b2c3d4e5f6' }

  it.each([
    ['no answer at all', silent],
    ['no answer in time', { ...silent, code: 'TIMEOUT' }],
    ['a gateway that gave up', { ...silent, status: 504 }],
  ])('names one cause and one fix for %s', (_case, trace) => {
    const parts = failureParts(t, 'Loading failed.', trace, { idApart: true })

    expect(parts.message).toBe(`Loading failed. ${cause}`)
    expect(parts.fix).toBe(en['error.unreached.fix'])
    expect(parts.technical?.at(-1)).toEqual(segment)
  })

  it('does not claim that a write did not arrive', () => {
    const parts = failureParts(t, '', { ...silent, write: true }, { idApart: true })

    expect(parts.message).toBe(unknown)
    expect(parts.fix).toBe(en['error.unreachedWrite.fix'])
  })

  it('asks to save again where the open form was being saved', () => {
    expect(failureParts(t, '', { ...silent, write: true }, { save: true }).fix).toBe(en['error.unreached.saveFix'])
  })

  it('keeps the fix the text brings along', () => {
    expect(failureParts(t, { message: 'Job not started.', fix: 'Start it again.' }, silent).fix).toBe('Start it again.')
  })

  it('tells an administrator that a proxy answered, and with what', () => {
    onTestFinished(() => {
      admin.value = false
    })
    expect(failureParts(t, '', { ...silent, status: 502 }, { idApart: true }).technical).toEqual([segment])
    admin.value = true
    const parts = failureParts(t, '', { ...silent, status: 502 }, { idApart: true })

    expect(parts.message).toBe(en['error.unavailable'])
    expect(parts.technical?.map((part) => part.text)).toContain(t('error.proxyAnswer', { status: 502 }))
  })

  it('has one sentence for each fact in either language', () => {
    for (const catalog of [de, en]) {
      expect(catalog['error.unreached'].match(/\./g)).toHaveLength(1)
      expect(catalog['error.outcomeUnknown'].match(/\./g)).toHaveLength(1)
    }
  })
})

describe('a write whose outcome nobody knows, a refusal in front of the server, a server that is away', () => {
  const t = catalogTranslate('de')
  const lost = { status: 0, reached: false, write: true }
  const user = { message: 'Ob der Benutzer angelegt wurde, ist unbekannt.', fix: 'In der Benutzerliste nachsehen.' }

  it.each([
    ['no answer', lost],
    ['a timeout of the server', { status: 504, reached: true, write: true }],
  ])('drops the sentence that calls it failed after %s', (_case, trace) => {
    const parts = failureParts(t, 'Speichern fehlgeschlagen.', trace)

    expect(parts.message).toBe(`${de['error.unreached']} ${de['error.outcomeUnknown']}`)
    expect(parts.fix).toBe(de['error.unreachedWrite.fix'])
  })

  it('takes the sentence and the fix of the object from the caller', () => {
    const parts = failureParts(t, 'Der Benutzer konnte nicht angelegt werden.', { ...lost, outcome: user })

    expect(parts).toEqual({ message: `${de['error.unreached']} ${user.message}`, fix: user.fix })
  })

  it('keeps the lead of a request that changes nothing', () => {
    expect(failureParts(t, 'Nicht geladen.', { status: 0, reached: false }).message).toBe(
      `Nicht geladen. ${de['error.unreached']}`,
    )
  })

  it.each([
    [403, 'error.refusedInFront'],
    [404, 'error.refusedInFront'],
    [429, 'error.status.429'],
  ] as const)('reads a %i in front of the server as the refusal it is', (status, cause) => {
    const parts = failureParts(t, 'Der Benutzer konnte nicht angelegt werden.', {
      status,
      reached: false,
      write: true,
      outcome: user,
    })

    expect(parts.message).toBe(`Der Benutzer konnte nicht angelegt werden. ${de[cause]}`)
    expect(parts.fix).toBe(de['error.refusedInFront.fix'])
  })

  it('asks to save again, not to reload, where a proxy refused a save', () => {
    expect(failureParts(t, '', { status: 403, reached: false, write: true }, { save: true }).fix).toBe(
      de['error.refusedInFront.saveFix'],
    )
  })

  it.each([502, 503])('says of a %i that the server is away, not the connection', (status) => {
    const read = failureParts(t, 'Nicht geladen.', { status, reached: false })
    const write = failureParts(t, 'Speichern fehlgeschlagen.', { status, reached: false, write: true })

    expect(read).toMatchObject({
      message: `Nicht geladen. ${de['error.unavailable']}`,
      fix: de['error.unavailable.fix'],
    })
    expect(write).toMatchObject({
      message: `${de['error.unavailable']} ${de['error.outcomeUnknown']}`,
      fix: de['error.unavailableWrite.fix'],
    })
  })

  it('names the proxy status to an administrator at a 504, and to nobody else', () => {
    onTestFinished(() => {
      admin.value = false
    })
    const trace = { status: 504, reached: false }
    expect(failureParts(t, '', trace).technical).toBeUndefined()
    admin.value = true

    expect(failureParts(t, '', trace).technical?.map((part) => part.text)).toEqual([
      t('error.proxyAnswer', { status: 504 }),
    ])
  })

  it.each([
    [{ status: 0, reached: false }, true],
    [{ status: 0, reached: false, code: 'TIMEOUT' }, true],
    [{ status: 500, reached: false }, true],
    [{ status: 504, reached: true }, true],
    [{ status: 500, reached: true }, false],
    [{ status: 408, reached: false }, false],
    [{ status: 403, reached: false }, false],
  ])('counts %o as unanswered: %s', (trace, expected) => {
    expect(apiFailureModule.lacksAnswer(trace)).toBe(expected)
  })
})

describe('answeredMessage on a retryable server error', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)

  it('names the cause a save names', () => {
    const details = { retryAfterSeconds: 12 }
    expect(
      answeredMessage(t, { status: 503, message: 'busy', reached: true, retryable: true, details }, 'lead'),
    ).toEqual(retryableMessage(t, details, 'lead'))
  })
})
