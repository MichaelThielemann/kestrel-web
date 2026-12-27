import { describe, expect, it } from 'vitest'
import { de } from './de'

describe('German quotation marks', () => {
  it('closes every „ with “, never with a straight quote', () => {
    const open = Object.entries(de)
      .filter(([, text]) => text.replace(/„[^„“"]*“/g, '').includes('„'))
      .map(([key]) => key)
    expect(open).toEqual([])
  })
})
