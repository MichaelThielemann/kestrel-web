import { describe, expect, it } from 'vitest'
import { deadReasonText } from './dead-reason'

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
