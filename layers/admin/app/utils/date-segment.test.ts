import { describe, expect, it } from 'vitest'
import { dateSegments, segmentAttributes, segmentText } from './date-segment'

const t = (key: string) => key
const text = (parts: Parameters<typeof dateSegments>[0], locale: string) =>
  dateSegments(parts, locale, t)
    .map((segment) => segment.text)
    .join('')

describe('segmentText', () => {
  it('shows day and month with two digits', () => {
    expect(segmentText('day', '1')).toBe('01')
    expect(segmentText('month', '9')).toBe('09')
    expect(segmentText('day', '24')).toBe('24')
  })

  it('leaves a leading zero and the year as they were typed', () => {
    expect(segmentText('day', '0')).toBe('0')
    expect(segmentText('month', '05')).toBe('05')
    expect(segmentText('year', '2')).toBe('2')
    expect(segmentText('year', '2026')).toBe('2026')
  })
})

describe('dateSegments', () => {
  it.each([
    ['de', '31.04.2027'],
    ['en', '04/31/2027'],
    ['en-GB', '31/04/2027'],
  ])('shows a day the month does not have in the order of %s', (locale, shown) => {
    expect(text({ day: '31', month: '4', year: '2027' }, locale)).toBe(shown)
  })

  it('shows an empty part with its placeholder', () => {
    expect(dateSegments({ day: '29', month: '', year: '' }, 'de', t).filter(({ part }) => part !== 'literal')).toEqual([
      { part: 'day', text: '29', empty: false },
      { part: 'month', text: 'datePicker.placeholder_month', empty: true },
      { part: 'year', text: 'datePicker.placeholder_year', empty: true },
    ])
  })
})

describe('segmentAttributes', () => {
  const parts = { day: '31', month: '02', year: '' }

  it('tell a screen reader what was typed, a month with its name', () => {
    expect(segmentAttributes('day', parts, 'de', t)).toMatchObject({ 'aria-valuenow': 31, 'aria-valuetext': '31' })
    expect(segmentAttributes('month', parts, 'de', t)).toMatchObject({
      'aria-valuenow': 2,
      'aria-valuetext': '2 - Februar',
    })
  })

  it('give a month no year has neither a name nor a value beyond the largest one', () => {
    expect(segmentAttributes('month', { day: '15', month: '13', year: '2028' }, 'de', t)).toMatchObject({
      'aria-valuemax': 12,
      'aria-valuenow': undefined,
      'aria-valuetext': '13',
    })
  })

  it('name each piece for the typing and the styles', () => {
    expect(
      (['day', 'month', 'year', 'literal'] as const).map(
        (part) => segmentAttributes(part, parts, 'de', t)['data-date-part'],
      ),
    ).toEqual(['day', 'month', 'year', 'literal'])
  })

  it('name an empty part as empty', () => {
    expect(segmentAttributes('year', parts, 'de', t)).toMatchObject({
      'aria-label': 'datePicker.segment_year',
      'aria-valuenow': undefined,
      'aria-valuetext': 'datePicker.empty',
      'data-placeholder': '',
    })
  })
})
