import { inspect } from 'node:util'
import { createError } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { originOf } from './error-origin'
import { reducedErrors } from './public-error'
import { errorCode, isSourceError } from './source-error'

const refused = () =>
  createError(
    new TypeError('fetch failed: http://10.0.0.7/feed?key=abc', {
      cause: Object.assign(new Error('connect 10.0.0.7:80'), { code: 'ECONNREFUSED' }),
    }),
  )

describe("the errors of a page's failed reads", () => {
  it('are reduced where they are kept, so nothing a component prints of one names the address or the key', () => {
    const log = vi.fn()
    const kept: Record<string, Error | undefined> = {}
    const errors = reducedErrors(kept, createError, log)
    const error = refused()
    errors.offers = error
    expect(errors.offers).toBe(kept.offers)
    expect(errors.offers).toMatchObject({ statusCode: 500, message: 'Internal Server Error' })
    expect(
      `${String(errors.offers)} ${JSON.stringify(errors.offers)} ${String(errors.offers?.cause)} ${errors.offers?.stack} ${inspect(errors.offers)}`,
    ).not.toMatch(/10\.0\.0\.7|abc|error-origin/)
    expect(log.mock.calls).toEqual([[error]])
    errors.offers = undefined
    expect(kept.offers).toBeUndefined()
  })

  it('still name their cause to the server log and the stored reason when a component throws one on', () => {
    const errors = reducedErrors<Record<string, Error | undefined>>({}, createError, vi.fn())
    const error = refused()
    errors.offers = error
    expect(originOf(errors.offers)).toBe(error)
    expect(originOf(error)).toBe(error)
    expect(errorCode(errors.offers)).toBe('ECONNREFUSED')
    expect(errorCode(new Error('offers', { cause: errors.offers }))).toBe('ECONNREFUSED')
    expect(isSourceError(errors.offers)).toBe(true)
    errors.gone = createError({ statusCode: 404 })
    expect(isSourceError(errors.gone)).toBe(false)
  })

  it('name the error a plain 500 was written for, once', () => {
    const log = vi.fn()
    let masked: unknown = refused()
    const whole = masked
    const errors = reducedErrors<Record<string, Error | undefined>>({}, createError, log, () => {
      const taken = masked
      masked = undefined
      return taken
    })
    const plain = createError({ statusCode: 500, statusMessage: 'Internal Server Error' })
    errors.offers = plain
    expect(errors.offers).toMatchObject({ statusCode: 500, message: 'Internal Server Error' })
    expect(originOf(errors.offers)).toBe(whole)
    expect(errorCode(errors.offers)).toBe('ECONNREFUSED')
    errors.prices = plain
    expect(originOf(errors.prices)).toBe(plain)
    expect(log.mock.calls).toEqual([[whole], [plain]])
  })
})
