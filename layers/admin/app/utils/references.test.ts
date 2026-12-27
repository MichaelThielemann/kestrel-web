import { describe, expect, it } from 'vitest'
import { referrersOf } from './references'

describe('referrersOf', () => {
  it('reads the structured referrers', () => {
    expect(
      referrersOf({
        referrers: [
          { type: 'pages', id: '1', fields: ['hero'] },
          { type: 'pages', id: '2', fields: ['body'] },
        ],
      }),
    ).toEqual([
      { type: 'pages', id: '1', fields: ['hero'] },
      { type: 'pages', id: '2', fields: ['body'] },
    ])
  })

  it('ignores the message text and answers an empty list without referrers', () => {
    expect(referrersOf(undefined)).toEqual([])
    expect(referrersOf({})).toEqual([])
  })
})
