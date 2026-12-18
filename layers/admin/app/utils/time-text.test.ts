import { describe, expect, it } from 'vitest'
import { parseTimeText, timeSlots, timeTextOf } from './time-text'

describe('parseTimeText', () => {
  it('reads the typed forms of a time of day as HH:MM', () => {
    expect(parseTimeText('9')).toBe('09:00')
    expect(parseTimeText('930')).toBe('09:30')
    expect(parseTimeText('9:30')).toBe('09:30')
    expect(parseTimeText('09.30')).toBe('09:30')
    expect(parseTimeText(' 1430 ')).toBe('14:30')
    expect(parseTimeText('23:59')).toBe('23:59')
  })

  it('pins how short and unusual digit runs are read', () => {
    expect(parseTimeText('123')).toBe('01:23')
    expect(parseTimeText('0930')).toBe('09:30')
    expect(parseTimeText('0')).toBe('00:00')
    expect(parseTimeText('9:75')).toBeUndefined()
    expect(parseTimeText('12345')).toBeUndefined()
    expect(parseTimeText('9:3')).toBeUndefined()
    expect(parseTimeText('-1')).toBeUndefined()
  })

  it('reads an empty text as no time', () => {
    expect(parseTimeText('')).toBeNull()
    expect(parseTimeText('   ')).toBeNull()
  })

  it('refuses a text that is no time of day', () => {
    expect(parseTimeText('24:00')).toBeUndefined()
    expect(parseTimeText('12:60')).toBeUndefined()
    expect(parseTimeText('noon')).toBeUndefined()
    expect(parseTimeText('1:2')).toBeUndefined()
  })
})

describe('timeTextOf', () => {
  it('shows hours and minutes of a model time', () => {
    expect(timeTextOf('09:30:00')).toBe('09:30')
    expect(timeTextOf('09:30')).toBe('09:30')
    expect(timeTextOf(null)).toBe('')
    expect(timeTextOf('later')).toBe('')
  })
})

describe('timeSlots', () => {
  it('lists the day in the given steps', () => {
    const slots = timeSlots(30)
    expect(slots).toHaveLength(48)
    expect(slots[0]).toBe('00:00')
    expect(slots[19]).toBe('09:30')
    expect(slots.at(-1)).toBe('23:30')
  })

  it('falls back to half hours for a step that does not divide the day sensibly', () => {
    expect(timeSlots(0)).toHaveLength(48)
    expect(timeSlots(-5)).toHaveLength(48)
    expect(timeSlots(15)).toHaveLength(96)
  })
})
