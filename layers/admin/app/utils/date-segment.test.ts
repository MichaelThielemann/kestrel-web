import { describe, expect, it } from 'vitest'
import { segmentText } from './date-segment'

describe('segmentText', () => {
  it('shows day and month with two digits', () => {
    expect(segmentText('day', '1')).toBe('01')
    expect(segmentText('month', '9')).toBe('09')
    expect(segmentText('day', '24')).toBe('24')
  })

  it('leaves the other parts and placeholders as they are', () => {
    expect(segmentText('year', '2026')).toBe('2026')
    expect(segmentText('hour', '9')).toBe('9')
    expect(segmentText('literal', '.')).toBe('.')
    expect(segmentText('day', 'tt')).toBe('tt')
  })
})
