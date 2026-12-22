import { describe, expect, it } from 'vitest'
import { ABANDONED_ERROR, deadReasonText } from './dead-reason'

const t = (key: string) => `t:${key}`

describe('deadReasonText', () => {
  it('translates the error of an abandoned row', () => {
    expect(deadReasonText(t, ABANDONED_ERROR)).toBe('t:events.reasonAbandoned')
  })

  it('keeps any other recorded error as it is', () => {
    expect(deadReasonText(t, 'status 500')).toBe('status 500')
  })
})
