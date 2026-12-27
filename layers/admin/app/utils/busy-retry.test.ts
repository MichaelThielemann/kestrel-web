import { describe, expect, it } from 'vitest'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import type { Translate } from '../actions/types'
import { busyRetryText, busyWaitMs, isServerBusy } from './busy-retry'
import { UploadTransportError } from './upload-transport-error'

const refusal = (details?: Record<string, unknown>, status = 503) =>
  new ApiError(status, 'request body not accepted', 'TRANSIENT', true, undefined, undefined, details)
const t: Translate = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key)

describe('isServerBusy', () => {
  it.each(['files', 'json'])('is true for the answer to a body without room in the part %s', (pot) => {
    expect(isServerBusy(refusal({ reason: 'body-budget', pot, retryAfterSeconds: 5 }))).toBe(true)
  })

  it.each([
    ['another retryable failure', refusal({ reason: 'storage-busy' })],
    ['a 503 without a reason', refusal()],
    [
      'a 503 of a proxy',
      new UploadTransportError(503, 'Service Unavailable', 'UNAVAILABLE', false, undefined, undefined, undefined, {
        requestId: 'r1',
      }),
    ],
    ['another status', refusal({ reason: 'body-budget' }, 500)],
    ['an error of the page', new Error('body-budget')],
  ])('is false for %s, which may have taken effect', (_name, error) => {
    expect(isServerBusy(error)).toBe(false)
  })
})

describe('busyWaitMs', () => {
  it('waits as long as the answer says, plus up to two seconds at random', () => {
    const named = refusal({ reason: 'body-budget', retryAfterSeconds: 8 })
    expect([busyWaitMs(named, () => 0), busyWaitMs(named, () => 0.5), busyWaitMs(named, () => 1)]).toEqual([
      8000, 9000, 10_000,
    ])
  })

  it.each([undefined, 0, -1, 'soon'])('waits five seconds when the answer says %s', (retryAfterSeconds) => {
    expect(busyWaitMs(refusal({ reason: 'body-budget', retryAfterSeconds }), () => 0)).toBe(5000)
  })
})

describe('busyRetryText', () => {
  it('is the same while the upload waits and while it is sent, so that nothing below it moves', () => {
    expect(busyRetryText(t, { attempt: 2, attempts: 5, waiting: true })).toBe('upload.busy.repeat {"n":2,"total":5}')
    expect(busyRetryText(t, { attempt: 2, attempts: 5, waiting: false })).toBe('upload.busy.repeat {"n":2,"total":5}')
  })
})
