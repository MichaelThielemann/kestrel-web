import { describe, expect, it } from 'vitest'
import { inlineCodeRuns } from './inline-code'

describe('inlineCodeRuns', () => {
  it('turns every backtick pair into a code run and keeps the text around it', () => {
    expect(inlineCodeRuns('Reads `params.id` from the `route`.')).toEqual([
      { text: 'Reads ', code: false },
      { text: 'params.id', code: true },
      { text: ' from the ', code: false },
      { text: 'route', code: true },
      { text: '.', code: false },
    ])
  })

  it('leaves a text without a pair as it is', () => {
    expect(inlineCodeRuns('no code here')).toEqual([{ text: 'no code here', code: false }])
    expect(inlineCodeRuns('one ` alone')).toEqual([{ text: 'one ` alone', code: false }])
    expect(inlineCodeRuns('')).toEqual([])
  })
})
