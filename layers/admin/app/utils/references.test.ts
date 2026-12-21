import { describe, expect, it } from 'vitest'
import { referrersOf } from './references'

describe('referrersOf', () => {
  it('reads the structured referrers and fills a missing field', () => {
    expect(referrersOf({ referrers: [{ type: 'pages', id: '1', field: 'hero' }, { type: 'pages', id: '2' }] })).toEqual([
      { type: 'pages', id: '1', field: 'hero' },
      { type: 'pages', id: '2', field: '' },
    ])
  })

  it('ignores the message text and answers an empty list without referrers', () => {
    expect(referrersOf(undefined)).toEqual([])
    expect(referrersOf({})).toEqual([])
  })
})
