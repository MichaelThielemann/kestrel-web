import { describe, expect, it } from 'vitest'
import { errorDiagnostic, errorHeadingKey, errorReference, isServerFailure } from './error-page'

describe('errorHeadingKey', () => {
  it.each([
    [404, 'notFound'],
    [403, 'forbidden'],
    [500, 'unavailable'],
    [503, 'unavailable'],
    [400, 'error'],
    [418, 'error'],
    [undefined, 'error'],
  ] as const)('maps status %s to %s', (status, key) => {
    expect(errorHeadingKey(status)).toBe(key)
  })
})

describe('errorDiagnostic', () => {
  const error = { statusCode: 500, statusMessage: 'Site unavailable', message: 'connect ECONNREFUSED 10.0.0.1' }

  it('is empty outside development', () => {
    expect(errorDiagnostic(error, false)).toBe('')
  })

  it('joins the status, its message and the error message in development', () => {
    expect(errorDiagnostic(error, true)).toBe('500 · Site unavailable · connect ECONNREFUSED 10.0.0.1')
  })

  it('skips parts that are not set', () => {
    expect(errorDiagnostic({ statusCode: 404 }, true)).toBe('404')
  })
})

describe('isServerFailure', () => {
  it('is true from 500 on only', () => {
    expect([404, 499, undefined].map((status) => isServerFailure(status))).toEqual([false, false, false])
    expect([500, 503].map((status) => isServerFailure(status))).toEqual([true, true])
  })
})

describe('errorReference', () => {
  it('reads the request id from the error data', () => {
    expect(errorReference({ data: { requestId: 'a1b2c3d4e5f6' } })).toBe('a1b2c3d4e5f6')
  })

  it.each([undefined, null, 'text', {}, { requestId: 5 }, { requestId: 'has space' }, { requestId: '<b>' }])(
    'ignores %j',
    (data) => {
      expect(errorReference({ data })).toBeNull()
    },
  )
})
