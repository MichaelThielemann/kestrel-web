import { describe, expect, it } from 'vitest'
import { storedValueText } from './datetime-value'

describe('storedValueText', () => {
  it('shows a stored value that is no number as it is stored, an array and an object as their JSON', () => {
    expect(storedValueText('tomorrow')).toBe('tomorrow')
    expect(storedValueText(['2026-01-01', null])).toBe('["2026-01-01",null]')
    expect(storedValueText({ from: 1 })).toBe('{"from":1}')
    expect(storedValueText(null)).toBe('null')
  })
})
