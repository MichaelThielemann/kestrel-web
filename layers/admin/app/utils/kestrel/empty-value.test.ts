import { describe, expect, it } from 'vitest'
import { isEmptyValue } from './empty-value'

describe('isEmptyValue', () => {
  it('counts a missing value, null, an empty text and an empty list as empty', () => {
    for (const value of [undefined, null, '', []]) expect(isEmptyValue(value)).toBe(true)
  })

  it('counts every other value as a value, a blank-looking one included', () => {
    for (const value of [' ', 0, false, ['media-1'], [''], {}, { type: 'external', url: '' }, '<p></p>'])
      expect(isEmptyValue(value)).toBe(false)
  })
})
