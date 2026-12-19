import { describe, expect, it } from 'vitest'
import { savedAgo } from './saved-ago'

const NOW = Date.UTC(2026, 11, 19, 12, 0, 0)
const MINUTE = 60_000

describe('savedAgo', () => {
  it('calls anything under a minute a moment', () => {
    expect(savedAgo(NOW - 59_000, NOW, 'en')).toEqual({ kind: 'moment' })
    expect(savedAgo(NOW, NOW, 'de')).toEqual({ kind: 'moment' })
  })

  it('treats a time ahead of the clock as a moment', () => {
    expect(savedAgo(NOW + 5 * MINUTE, NOW, 'en')).toEqual({ kind: 'moment' })
  })

  it('counts minutes, hours and days in the short form of the language', () => {
    expect(savedAgo(NOW - 2 * MINUTE, NOW, 'de')).toEqual({ kind: 'ago', text: 'vor 2 Min.' })
    expect(savedAgo(NOW - 3 * 60 * MINUTE, NOW, 'de')).toEqual({ kind: 'ago', text: 'vor 3 Std.' })
    expect(savedAgo(NOW - 2 * 24 * 60 * MINUTE, NOW, 'en')).toEqual({ kind: 'ago', text: '2 days ago' })
  })

  it('falls back to a date from a week on', () => {
    expect(savedAgo(NOW - 7 * 24 * 60 * MINUTE, NOW, 'en')).toEqual({ kind: 'date' })
  })
})
