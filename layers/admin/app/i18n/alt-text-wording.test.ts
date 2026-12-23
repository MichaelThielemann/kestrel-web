import { describe, expect, it } from 'vitest'
import { de } from './de'

describe('German wording of the text alternative', () => {
  it('says Alternativtext, never the short form', () => {
    expect(Object.entries(de).filter(([, message]) => message.includes('Alt-Text'))).toEqual([])
  })
})
