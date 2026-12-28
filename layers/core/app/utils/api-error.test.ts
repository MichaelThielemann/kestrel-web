import { createError } from 'h3'
import { describe, expect, it } from 'vitest'
import * as apiErrorModule from './api-error'
import {
  answeredByServer,
  ApiError,
  apiErrorCode,
  apiErrorMessage,
  apiErrorRetryable,
  apiErrorRunId,
  apiErrorStatus,
  refuseAnswerFromFront,
  toApiError,
} from './api-error'

describe('api-error.ts exports', () => {
  it('never exports mediaFileUrl, which would build a download URL without the downloadMedia capability', () => {
    expect('mediaFileUrl' in apiErrorModule).toBe(false)
  })
})

describe('ApiError', () => {
  it('is an error raised with a status, which createError() leaves as it is', () => {
    const missing = new ApiError(404, 'no such page', 'NOT_FOUND')
    expect(createError(missing)).toBe(missing)
    expect(missing).toMatchObject({ name: 'ApiError', status: 404, statusCode: 404, unhandled: false })
    expect(new ApiError(0, 'Request failed')).toMatchObject({ status: 0, statusCode: 500 })
  })
})

describe('toApiError', () => {
  it('extracts status, message and runId from a fetch error body', () => {
    const fetchError = { status: 500, data: { error: 'boom', runId: 'run-123' } }
    const err = toApiError(fetchError)
    expect(err.status).toBe(500)
    expect(err.message).toBe('boom')
    expect(err.runId).toBe('run-123')
  })

  it('extracts code and retryable from a kestrel error body', () => {
    const fetchError = {
      status: 503,
      data: { error: 'busy', code: 'TRANSIENT', retryable: true, details: { retryAfterSeconds: 5 } },
    }
    const err = toApiError(fetchError)
    expect(err.code).toBe('TRANSIENT')
    expect(err.retryable).toBe(true)
    expect(err.details).toEqual({ retryAfterSeconds: 5 })
    expect(apiErrorCode(fetchError)).toBe('TRANSIENT')
    expect(apiErrorRetryable(fetchError)).toBe(true)
  })

  it('falls back to INTERNAL and not retryable when the body is not a kestrel error', () => {
    const nitroError = { status: 503, data: '<html>booting</html>' }
    expect(apiErrorCode(nitroError)).toBe('INTERNAL')
    expect(apiErrorRetryable(nitroError)).toBe(false)
  })

  it('leaves runId undefined when the server did not send one', () => {
    const fetchError = { status: 400, data: { error: 'bad request' } }
    expect(apiErrorRunId(fetchError)).toBeUndefined()
  })

  it('passes an existing ApiError through unchanged', () => {
    const original = new ApiError(500, 'boom', 'INTERNAL', false, 'run-1')
    expect(toApiError(original)).toBe(original)
  })

  it('apiErrorMessage and apiErrorStatus mirror the fields consumers already rely on', () => {
    const fetchError = { status: 404, data: { error: 'not found' } }
    expect(apiErrorMessage(fetchError)).toBe('not found')
    expect(apiErrorStatus(fetchError)).toBe(404)
  })
})

describe('toApiError on a failed request', () => {
  const sent = (id: string) => ({ headers: new Headers({ 'x-request-id': id }) })
  const answer = (headers: Record<string, string> = {}) => ({ headers: new Headers(headers) })

  it('keeps the id the request was sent with and counts a kestrel answer as reached', () => {
    const err = toApiError({
      status: 409,
      data: { error: 'conflict', code: 'CONFLICT' },
      options: sent('a1b2c3d4e5f6'),
      response: answer({ 'x-kestrel-run-id': 'run-1' }),
    })
    expect(err.requestId).toBe('a1b2c3d4e5f6')
    expect(err.reached).toBe(true)
    expect(err.message).toBe('conflict')
  })

  it('counts a request without any answer as not reached', () => {
    const err = toApiError({
      name: 'FetchError',
      message: '[GET] "/api/pages": <no response> Failed to fetch',
      options: sent('0a0b0c0d0e0f'),
    })
    expect(err.status).toBe(0)
    expect(err.reached).toBe(false)
    expect(err.requestId).toBe('0a0b0c0d0e0f')
    expect(err.message).toBe('Request failed')
  })

  it('counts a proxy page without the run id header as not reached and never takes its HTML as the message', () => {
    const err = toApiError({
      status: 413,
      data: '<html><body><h1>413 Request Entity Too Large</h1></body></html>',
      options: sent('f0e1d2c3b4a5'),
      response: answer({ 'content-type': 'text/html' }),
    })
    expect(err.status).toBe(413)
    expect(err.reached).toBe(false)
    expect(err.message).toBe('Request failed')
  })

  it('counts a JSON answer of the host server as reached', () => {
    const err = toApiError({
      status: 503,
      data: { error: true, statusCode: 503, statusMessage: 'Service Unavailable', message: 'booting' },
      options: sent('aaaaaaaaaaaa'),
      response: answer(),
    })
    expect(err.reached).toBe(true)
  })

  it('counts a JSON error page of a gateway in front of the server as not reached', () => {
    const err = toApiError({
      status: 413,
      data: { message: 'Request size limit exceeded' },
      options: sent('f0e1d2c3b4a5'),
      response: answer({ 'content-type': 'application/json' }),
    })
    expect(err.reached).toBe(false)
    expect(err.message).toBe('Request failed')
    const gateway = toApiError({
      status: 502,
      data: { statusCode: 502, message: 'upstream unavailable', error: 'Bad Gateway' },
      options: sent('f0e1d2c3b4a5'),
      response: answer({ 'content-type': 'application/json' }),
    })
    expect(gateway.reached).toBe(false)
    expect(gateway.message).toBe('Request failed')
  })

  it('leaves the message of a host server answer empty instead of taking the text the fetch error was built with', () => {
    const err = toApiError({
      status: 500,
      data: { error: true, statusCode: 500, message: 'Server Error' },
      message: '[POST] "/api/media": 500 Server Error',
      options: sent('aaaaaaaaaaaa'),
      response: answer(),
    })
    expect(err.reached).toBe(true)
    expect(err.message).toBe('')
    const refused = toApiError({
      status: 403,
      data: { error: true, statusCode: 403, statusMessage: 'Forbidden' },
      message: '[PATCH] "/api/pages/p1": 403 ',
      options: sent('aaaaaaaaaaaa'),
      response: answer(),
    })
    expect(refused.message).toBe('')
  })

  it('keeps the message of an error that no request threw', () => {
    expect(toApiError(new Error('boom')).message).toBe('boom')
  })

  it('takes a trace passed by the caller over what the error carries', () => {
    const err = toApiError({ status: 400, data: { error: 'bad', code: 'VALIDATION' } }, { requestId: 'given-id' })
    expect(err.requestId).toBe('given-id')
    expect(err.reached).toBe(true)
  })
})

describe('answeredByServer', () => {
  it('counts a kestrel error body, a host server error body or a run id header as an answer of kestrel or the host server', () => {
    expect(answeredByServer({ error: 'not found', code: 'NOT_FOUND' }, null)).toBe(true)
    expect(answeredByServer({ error: true, statusCode: 503 }, null)).toBe(true)
    expect(answeredByServer(undefined, 'run-1')).toBe(true)
  })

  it('counts the error body of a bare h3 server, which carries a status message and no error field, as an answer of the host server', () => {
    expect(answeredByServer({ statusCode: 403, statusMessage: 'Forbidden', data: {} }, null)).toBe(true)
  })

  it('counts the JSON errors of common gateways in front of the server as an answer from in front of it', () => {
    expect(
      answeredByServer({ statusCode: 429, message: 'Rate limit is exceeded. Try again in 5 seconds.' }, null),
    ).toBe(false)
    expect(answeredByServer({ statusCode: 502, message: 'upstream unavailable', error: 'Bad Gateway' }, null)).toBe(
      false,
    )
    expect(answeredByServer({ error: true, statusCode: '502' }, null)).toBe(false)
  })

  it('counts any other JSON object as an answer from in front of the server', () => {
    expect(answeredByServer({ message: 'Request size limit exceeded' }, null)).toBe(false)
    expect(answeredByServer({ error: true }, null)).toBe(false)
    expect(answeredByServer({ error: 'rate limited' }, null)).toBe(false)
  })

  it('counts a page or an empty body without the run id header as an answer from in front of the server', () => {
    expect(answeredByServer('<html>502</html>', null)).toBe(false)
    expect(answeredByServer(undefined, undefined)).toBe(false)
    expect(answeredByServer(['a'], null)).toBe(false)
  })
})

describe('refuseAnswerFromFront', () => {
  const sent = { headers: new Headers({ 'x-request-id': 'a1b2c3d4e5f6' }) }
  const answer = (init: { status?: number; type?: string; redirected?: boolean; data?: unknown }) => ({
    ok: (init.status ?? 200) < 300,
    status: init.status ?? 200,
    redirected: init.redirected ?? false,
    headers: new Headers(init.type ? { 'content-type': init.type } : {}),
    _data: init.data,
  })
  const refusal = (context: Parameters<typeof refuseAnswerFromFront>[0]): unknown => {
    try {
      refuseAnswerFromFront(context)
      return null
    } catch (e) {
      return e
    }
  }

  it('lets a JSON answer, an empty answer and an error answer through', () => {
    expect(refusal({ options: sent, response: answer({ type: 'application/json', data: { id: 'p1' } }) })).toBeNull()
    expect(refusal({ options: sent, response: answer({ type: 'application/problem+json', data: [] }) })).toBeNull()
    expect(refusal({ options: sent, response: answer({ status: 204 }) })).toBeNull()
    expect(
      refusal({ options: sent, response: answer({ status: 502, type: 'text/html', data: '<html>502</html>' }) }),
    ).toBeNull()
  })

  it('rejects a 2xx page that is not JSON as an answer that did not reach the server, with the request id', () => {
    const refused = refusal({ options: sent, response: answer({ type: 'text/html', data: '<html>Sign in</html>' }) })
    if (!(refused instanceof ApiError)) throw new Error('expected an ApiError')
    expect(refused.reached).toBe(false)
    expect(refused.status).toBe(200)
    expect(refused.requestId).toBe('a1b2c3d4e5f6')
    expect(refused.message).not.toContain('<html>')
  })

  it('rejects a 2xx answer reached by a redirect, even one written as JSON', () => {
    const refused = refusal({
      options: sent,
      response: answer({ type: 'application/json', redirected: true, data: { ok: true } }),
    })
    expect(refused instanceof ApiError && refused.reached).toBe(false)
  })

  it('leaves an answer alone whose caller asked for another response type', () => {
    expect(
      refusal({
        options: { ...sent, responseType: 'blob' },
        response: answer({ type: 'image/png', redirected: true, data: 'binary' }),
      }),
    ).toBeNull()
  })
})

describe('toApiError after a time limit', () => {
  it('reads a request the time limit of $fetch ended as TIMEOUT, not as one that was refused on the way', () => {
    const fetchError = Object.assign(
      new Error('[GET] "/x": <no response> [TimeoutError]: The operation was aborted due to timeout'),
      {
        name: 'FetchError',
        options: {},
        cause: Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }),
      },
    )
    const err = toApiError(fetchError)
    expect([err.code, err.status, err.reached]).toEqual(['TIMEOUT', 0, false])
  })
})

describe('what a failed request says about its method', () => {
  const failed = (method: string | undefined) =>
    toApiError({ options: { headers: new Headers(), ...(method === undefined ? {} : { method }) } })

  it('marks a request that changes something', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'patch']) expect(failed(method).write).toBe(true)
    for (const method of ['GET', 'HEAD', undefined]) expect(failed(method).write).toBe(false)
  })

  it('takes the word of the caller over the method', () => {
    expect(toApiError({ options: { headers: new Headers(), method: 'POST' } }, { write: false }).write).toBe(false)
  })
})

describe('a caller that knows its request may be repeated', () => {
  it('takes the write mark off an error that already is an ApiError', () => {
    const thrown = new ApiError(502, 'Request failed', 'HTTP', false, undefined, undefined, undefined, {
      requestId: 'a1',
      reached: false,
      write: true,
    })

    const taken = toApiError(thrown, { write: false })

    expect(taken).toMatchObject({ status: 502, code: 'HTTP', requestId: 'a1', reached: false, write: false })
  })
})
