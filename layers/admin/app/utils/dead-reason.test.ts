import { describe, expect, it } from 'vitest'
import { deadFailure, deadReasonText } from './dead-reason'

const t = (key: string) => `t:${key}`

describe('deadReasonText', () => {
  it('translates an abandoned and a crashed row by its reason code', () => {
    expect(deadReasonText(t, { reason: 'abandoned', error: 'any text' })).toBe('t:events.reasonAbandoned')
    expect(deadReasonText(t, { reason: 'crashed', error: 'any text' })).toBe('t:events.reasonCrashed')
  })

  it('keeps the recorded error of a failed row', () => {
    expect(deadReasonText(t, { reason: 'failed', error: 'status 500' })).toBe('status 500')
  })
})

describe('deadFailure', () => {
  const t = (key: string) => key

  it('words the reason of a failed delivery beside the recorded error', () => {
    const shown = deadFailure(t, { reason: 'failed', error: 'put failed', failure: { reason: 'storage-full' } })

    expect(shown).toMatchObject({ cause: 'reason.storage.storage-full', server: 'put failed' })
  })

  it('leaves a row without a worded reason as its text', () => {
    expect(deadFailure(t, { reason: 'failed', error: 'status 500' })).toEqual({
      cause: 'reason.seeServerMessage',
      server: 'status 500',
    })
    expect(deadFailure(t, { reason: 'crashed', error: 'x', failure: { reason: 'storage-full' } })).toEqual({
      cause: 'events.reasonCrashed',
      server: null,
    })
  })
})
