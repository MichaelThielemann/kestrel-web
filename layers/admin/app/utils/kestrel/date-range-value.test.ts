import { describe, expect, it } from 'vitest'
import { dateRangeDisplay, dateRangeDuration, dateRangeProblem, dateRangeToText, textToDateRange } from './date-range-value'

const BERLIN = 'Europe/Berlin'
const NOV_24_MIDNIGHT_BERLIN = Date.UTC(2026, 10, 23, 23, 0)
const NOV_28_LAST_MS_BERLIN = Date.UTC(2026, 10, 28, 23, 0) - 1

describe('a date range without time in the site time zone', () => {
  it('stores From as the start and To as the last millisecond of its day', () => {
    expect(textToDateRange({ from: '2026-11-24', to: '2026-11-28' }, 'date', BERLIN, null)).toEqual({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN })
  })

  it('shows the stored ends as their days in the site time zone', () => {
    expect(dateRangeToText({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN }, 'date', BERLIN)).toEqual({ from: '2026-11-24', to: '2026-11-28' })
    expect(dateRangeToText({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN }, 'date', 'Asia/Tokyo')).toEqual({ from: '2026-11-24', to: '2026-11-29' })
  })

  it('takes a one-day range from midnight to the end of that day across a clock change', () => {
    const range = textToDateRange({ from: '2026-10-25', to: '2026-10-25' }, 'date', BERLIN, null)
    expect(range.from).toBe(Date.UTC(2026, 9, 24, 22, 0))
    expect(range.to).toBe(Date.UTC(2026, 9, 25, 23, 0) - 1)
  })
})

describe('a date range with time in the site time zone', () => {
  it('stores and shows the minutes of both ends in that zone', () => {
    const range = textToDateRange({ from: '2026-11-24T09:30', to: '2026-11-28T18:00' }, 'datetime', BERLIN, null)
    expect(range).toEqual({ from: Date.UTC(2026, 10, 24, 8, 30), to: Date.UTC(2026, 10, 28, 17, 0) })
    expect(dateRangeToText(range, 'datetime', BERLIN)).toEqual({ from: '2026-11-24T09:30', to: '2026-11-28T18:00' })
  })

  it('keeps the stored value of the end the editor did not touch', () => {
    const current = { from: Date.UTC(2026, 10, 24, 8, 30, 15), to: Date.UTC(2026, 10, 28, 17, 0) }
    const next = textToDateRange({ from: '2026-11-24T09:30', to: '2026-11-29T18:00' }, 'datetime', BERLIN, current)
    expect(next.from).toBe(current.from)
    expect(next.to).toBe(Date.UTC(2026, 10, 29, 17, 0))
  })

  it('stores a cleared end as null and reads a missing value as two open ends', () => {
    expect(textToDateRange({ from: '2026-11-24T09:30', to: null }, 'datetime', BERLIN, null)).toEqual({ from: Date.UTC(2026, 10, 24, 8, 30), to: null })
    expect(dateRangeToText(undefined, 'datetime', BERLIN)).toEqual({ from: null, to: null })
    expect(dateRangeToText('not a range', 'datetime', BERLIN)).toEqual({ from: null, to: null })
  })

  it('reads and writes in the runtime zone without a site time zone', () => {
    const range = textToDateRange({ from: '2026-11-24T09:30', to: null }, 'datetime', null, null)
    expect(range.from).toBe(new Date(2026, 10, 24, 9, 30).getTime())
    expect(dateRangeToText(range, 'datetime', null)).toEqual({ from: '2026-11-24T09:30', to: null })
    expect(textToDateRange({ from: null, to: '2026-11-28' }, 'date', null, null).to).toBe(new Date(2026, 10, 29).getTime() - 1)
  })
})

describe('dateRangeProblem', () => {
  it('names the order, the missing end of a required range and a value of another shape', () => {
    expect(dateRangeProblem({ from: 2, to: 1 }, false, 'datetime')).toBe('order')
    expect(dateRangeProblem({ from: 1, to: 1 }, false, 'date')).toBeNull()
    expect(dateRangeProblem({ from: 1, to: null }, true, 'datetime')).toBe('bothEnds')
    expect(dateRangeProblem({ from: null, to: null }, true, 'datetime')).toBe('required')
    expect(dateRangeProblem([1, 2], false, 'datetime')).toBe('invalid')
    expect(dateRangeProblem({ from: 1, to: 2 }, true, 'datetime')).toBeNull()
  })

  it('wants the end of a time range not before its start, on the same day', () => {
    expect(dateRangeProblem({ from: '09:00', to: '17:30' }, true, 'time')).toBeNull()
    expect(dateRangeProblem({ from: '09:00', to: '09:00' }, false, 'time')).toBeNull()
    expect(dateRangeProblem({ from: '22:00', to: '02:00' }, false, 'time')).toBe('order')
    expect(dateRangeProblem({ from: '09:00', to: null }, false, 'time')).toBeNull()
    expect(dateRangeProblem({ from: 1_000, to: null }, false, 'time')).toBe('invalid')
    expect(dateRangeProblem({ from: '9:00', to: null }, false, 'time')).toBe('invalid')
  })
})

describe('dateRangeDisplay', () => {
  it('writes the range in the given zone and language', () => {
    expect(dateRangeDisplay({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN }, 'de-DE', 'date', BERLIN)).toBe('24.–28.11.2026')
    expect(dateRangeDisplay({ from: null, to: null }, 'de-DE', 'date', BERLIN)).toBe('')
  })
})

describe('a time-of-day range', () => {
  it('stores the typed times as they are, without a date or a zone', () => {
    expect(textToDateRange({ from: '09:00', to: '17:30' }, 'time', BERLIN, null)).toEqual({ from: '09:00', to: '17:30' })
    expect(textToDateRange({ from: '09:00', to: null }, 'time', null, null)).toEqual({ from: '09:00', to: null })
    expect(dateRangeToText({ from: '09:00', to: '17:30' }, 'time', 'Pacific/Auckland')).toEqual({ from: '09:00', to: '17:30' })
    expect(dateRangeToText({ from: 1_000, to: null }, 'time', BERLIN)).toEqual({ from: null, to: null })
  })

  it('is written as the stored times', () => {
    expect(dateRangeDisplay({ from: '09:00', to: '17:30' }, 'de-DE', 'time', null)).toMatch(/^09:00\s?–\s?17:30/)
  })
})

describe('dateRangeDuration', () => {
  it('counts the days of a date range, the first and the last included', () => {
    expect(dateRangeDuration({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_28_LAST_MS_BERLIN }, 'de', 'date')).toBe('5 Tage')
    expect(dateRangeDuration({ from: NOV_24_MIDNIGHT_BERLIN, to: NOV_24_MIDNIGHT_BERLIN + 86_400_000 - 1 }, 'en', 'date')).toBe('1 day')
  })

  it('counts a range across the change to summer time as whole days', () => {
    const march28 = Date.UTC(2026, 2, 27, 23, 0)
    const march29End = Date.UTC(2026, 2, 29, 22, 0) - 1
    expect(dateRangeDuration({ from: march28, to: march29End }, 'en', 'date')).toBe('2 days')
  })

  it('writes the hours and minutes of a time-of-day range', () => {
    expect(dateRangeDuration({ from: '09:00', to: '17:30' }, 'de', 'time')).toBe('8 Std. 30 Min.')
    expect(dateRangeDuration({ from: '09:00', to: '12:00' }, 'en', 'time')).toBe('3 hr')
  })

  it('writes days, hours and minutes of a range with times', () => {
    const from = Date.UTC(2026, 10, 24, 8, 30)
    expect(dateRangeDuration({ from, to: from + ((4 * 24 + 8) * 60 + 30) * 60_000 }, 'de', 'datetime')).toBe('4 Tage 8 Std. 30 Min.')
  })

  it('gives nothing for an open end, a reversed or empty range and an unreadable value', () => {
    expect(dateRangeDuration({ from: '09:00', to: null }, 'en', 'time')).toBeNull()
    expect(dateRangeDuration({ from: '17:30', to: '09:00' }, 'en', 'time')).toBeNull()
    expect(dateRangeDuration({ from: 5, to: 5 }, 'en', 'datetime')).toBeNull()
    expect(dateRangeDuration('soon', 'en', 'datetime')).toBeNull()
  })
})
