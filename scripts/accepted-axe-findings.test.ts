import { describe, expect, it } from 'vitest'
import { compareAccepted, type AxeFinding } from './accepted-axe-findings'

const accepted = [
  {
    rule: 'color-contrast',
    title: 'UI/Box',
    stories: ['Locked'],
    targets: ['.chip', '.mark'],
    reason: 'It is inactive.',
  },
]
const finding = (over: Partial<AxeFinding> = {}): AxeFinding => ({
  story: 'UI/Box / Locked',
  theme: 'light',
  rule: 'color-contrast',
  targets: ['.mark', '.chip'],
  ...over,
})

describe('the accepted findings of the component catalogue', () => {
  it('let a run pass that has exactly them', () => {
    expect(compareAccepted([finding(), finding({ theme: 'dark' })], ['light', 'dark'], accepted)).toEqual({
      unexpected: [],
      gone: [],
    })
  })

  it('hold for their rule and their story only', () => {
    const others = [
      finding({ rule: 'aria-hidden-focus' }),
      finding({ story: 'UI/Box / Open' }),
      finding({ story: 'UI/Card / Locked' }),
    ]
    expect(compareAccepted([finding(), ...others], ['light'], accepted)).toEqual({ unexpected: others, gone: [] })
  })

  it('hold for their elements only', () => {
    const wider = finding({ targets: ['.chip', '.mark', '.label'] })
    expect(compareAccepted([wider], ['light'], accepted)).toEqual({ unexpected: [wider], gone: [] })
  })

  it('are named once they no longer occur, in one theme or at one element too', () => {
    const { unexpected, gone } = compareAccepted(
      [finding(), finding({ theme: 'dark', targets: ['.chip'] })],
      ['light', 'dark', 'more'],
      accepted,
    )
    expect(unexpected).toEqual([])
    expect(gone.map(({ theme }) => theme)).toEqual(['dark', 'more'])
  })
})
