import { describe, expect, it } from 'vitest'
import { errorDiagnostic, errorHeadingKey } from './error-page'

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
