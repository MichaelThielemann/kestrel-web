import { describe, expect, it } from 'vitest'
import { publicError } from './public-error'

describe('what a page says about an error', () => {
  it('is the status with its standard text, without message, data and a foreign status text', () => {
    const error = Object.assign(new Error('[GET] "http://10.0.0.7/feed?key=abc": 503 Feed node 4 down'), {
      statusCode: 503,
      statusMessage: 'Feed node 4 down',
      data: { host: '10.0.0.7' },
      cause: 'x',
    })
    expect(publicError(error)).toEqual({
      statusCode: 503,
      statusMessage: 'Service Unavailable',
      message: 'Service Unavailable',
    })
    expect(publicError({ status: 404, message: 'no such feed' })).toEqual({
      statusCode: 404,
      statusMessage: 'Not Found',
      message: 'Not Found',
    })
  })

  it('is a 500 for an error without a status of a failure, and names an unassigned status', () => {
    for (const error of [new TypeError('x'), 'x', undefined, { statusCode: 200 }])
      expect(publicError(error).statusCode).toBe(500)
    expect(publicError({ statusCode: 599 }).message).toBe('Error')
  })

  it('keeps the id of the failed request, and only in the form of one', () => {
    expect(publicError({ statusCode: 503, data: { requestId: 'r-1', host: '10.0.0.7' } }).data).toEqual({
      requestId: 'r-1',
    })
    expect(publicError({ statusCode: 503, data: { requestId: 'http://10.0.0.7' } })).not.toHaveProperty('data')
  })
})
