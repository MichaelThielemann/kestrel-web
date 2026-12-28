import { describe, expect, it } from 'vitest'
import { createError } from 'h3'
import { ApiError } from './api-error'
import { errorCode, isSourceError } from './source-error'

const coded = (code: string): Error => Object.assign(new Error('connect failed'), { code })
const named = (name: string): Error => Object.assign(new Error('failed'), { name })

describe('isSourceError', () => {
  it.each<[string, unknown]>([
    ['a refused connection', coded('ECONNREFUSED')],
    ['a host that has no address', coded('EAI_AGAIN')],
    ['a timeout of the fetch client', coded('UND_ERR_CONNECT_TIMEOUT')],
    ['a failed fetch with a network cause', new TypeError('fetch failed', { cause: coded('ENOTFOUND') })],
    ['several refused addresses', new AggregateError([coded('ECONNREFUSED'), coded('ECONNREFUSED')])],
    ['an answer $fetch refused', Object.assign(named('FetchError'), { statusCode: 404 })],
    ['an error thrown with status 503', createError({ statusCode: 503 })],
    ['an API answer of 500', new ApiError(500, 'storage is full')],
    ['an API nobody reached', new ApiError(0, '', 'HTTP', false, undefined, undefined, undefined, { reached: false })],
  ])('counts %s', (_name, error) => {
    expect(isSourceError(error)).toBe(true)
  })

  it.each<[string, unknown]>([
    ['an error of the code', new TypeError('props.items is undefined')],
    [
      'such an error wrapped with status 500',
      Object.assign(createError(new TypeError('nav is undefined')), { unhandled: true }),
    ],
    ['an address that cannot be read', new TypeError('fetch failed', { cause: coded('ERR_INVALID_URL') })],
    ['a page that is not there', createError({ statusCode: 404 })],
    ['a thrown text', 'ECONNREFUSED'],
    ['an API error without an answer that names no reach', new ApiError(0, 'x is undefined')],
  ])('does not count %s', (_name, error) => {
    expect(isSourceError(error)).toBe(false)
  })

  it('ends on a cause that leads back to the error', () => {
    const error = new Error('loop')
    error.cause = error
    expect(isSourceError(error)).toBe(false)
  })
})

describe('the code told of an error', () => {
  it.each<[string, unknown, string | undefined]>([
    ['the class of an error of the code', new TypeError('props.items is undefined'), 'TypeError'],
    [
      'the class behind an error wrapped with status 500',
      Object.assign(createError(new TypeError('nav is undefined')), { unhandled: true }),
      'TypeError',
    ],
    [
      'the system code of a failed connection, also below other errors',
      createError(new TypeError('fetch failed', { cause: coded('ECONNREFUSED') })),
      'ECONNREFUSED',
    ],
    [
      'the status of an answer',
      createError({ statusCode: 503, message: 'the feed at 10.0.0.7 is closed' }),
      'HTTP 503',
    ],
    [
      'nothing of a code of another form',
      Object.assign(new Error('x'), { code: 'http://10.0.0.7', name: 'feed 10.0.0.7' }),
      undefined,
    ],
    ['nothing of a thrown text', 'ECONNREFUSED', undefined],
    ['the status of an API answer', new ApiError(503, 'closed'), 'HTTP 503'],
    ['the class of an API error without an answer', new ApiError(0, 'x is undefined'), 'ApiError'],
  ])('is %s', (_name, error, code) => {
    expect(errorCode(error)).toBe(code)
  })
})

it('reads the status code of an error whose status is a word', () => {
  expect(isSourceError(Object.assign(new Error('x'), { status: 'error', statusCode: 502 }))).toBe(true)
  expect(isSourceError(Object.assign(new Error('x'), { status: 'error', statusCode: 404 }))).toBe(false)
})
