import { describe, expect, it } from 'vitest'
import { CalendarDate } from '@internationalized/date'
import { lastDayOf, partsOfDate, pastedDate, readTypedDate, stepPart, typeDigit, type DatePart } from './date-typing'

const typed = (day: string, month: string, year: string) => ({ day, month, year })
const TODAY = new CalendarDate(2026, 12, 26)

describe('readTypedDate', () => {
  it.each([
    ['29', '02', '2028'],
    ['1', '3', '2027'],
    ['31', '12', '0028'],
  ])('reads %s %s %s', (day, month, year) => {
    expect(readTypedDate(typed(day, month, year))).toEqual({ date: new CalendarDate(Number(year), Number(month), Number(day)), problem: null })
  })

  it.each([['29', '02', '2027'], ['30', '02', '2028'], ['31', '04', '2027'], ['29', '02', '2100']])('finds no such day in %s %s %s', (day, month, year) => {
    expect(readTypedDate(typed(day, month, year)).problem).toBe('noSuchDay')
  })

  it.each([['29', '02', ''], ['', '02', '2028'], ['29', '', '2028'], ['29', '02', '202'], ['0', '02', '2028'], ['29', '02', '0000']])('finds "%s" "%s" "%s" partial', (day, month, year) => {
    expect(readTypedDate(typed(day, month, year)).problem).toBe('partial')
  })

  it('reads empty parts as no date', () => {
    expect(readTypedDate(partsOfDate(undefined))).toEqual({ date: undefined, problem: null })
  })
})

describe('partsOfDate', () => {
  it('writes the year with four digits, so that what it gives reads as the same date', () => {
    const date = new CalendarDate(28, 2, 9)
    expect(partsOfDate(date)).toEqual(typed('9', '2', '0028'))
    expect(readTypedDate(partsOfDate(date)).date?.toString()).toBe(date.toString())
  })
})

describe('lastDayOf', () => {
  it.each([[typed('', '', ''), 31], [typed('', '2', ''), 29], [typed('', '2', '2027'), 28], [typed('', '2', '2028'), 29], [typed('', '04', ''), 30]])('is for %j the %i', (parts, last) => {
    expect(lastDayOf(parts)).toBe(last)
  })
})

describe('typeDigit', () => {
  it.each<[DatePart, string, string, string, boolean]>([
    ['day', '', '2', '2', false],
    ['day', '2', '9', '29', true],
    ['day', '', '4', '4', true],
    ['day', '3', '2', '2', false],
    ['day', '0', '5', '05', true],
    ['day', '29', '1', '1', false],
    ['month', '', '1', '1', false],
    ['month', '', '2', '2', true],
    ['month', '1', '2', '12', true],
    ['month', '1', '5', '5', true],
    ['year', '202', '8', '2028', true],
    ['year', '', '0', '0', false],
    ['year', '2028', '1', '1', false],
  ])('makes of the %s "%s" and the digit %s "%s", full: %s', (part, before, digit, text, full) => {
    expect(typeDigit(part, before, digit)).toEqual({ text, full })
  })
})

describe('stepPart', () => {
  it.each<[DatePart, 1 | -1, ReturnType<typeof typed>, string]>([
    ['day', 1, typed('28', '02', '2027'), '1'],
    ['day', 1, typed('28', '02', ''), '29'],
    ['day', -1, typed('1', '04', '2027'), '30'],
    ['day', -1, typed('31', '02', '2027'), '28'],
    ['month', 1, typed('31', '12', '2027'), '1'],
    ['month', -1, typed('31', '1', '2027'), '12'],
    ['year', 1, typed('29', '02', '2028'), '2029'],
    ['year', -1, typed('', '', '0100'), '0099'],
    ['day', 1, typed('', '02', '2027'), '26'],
    ['year', -1, typed('', '', ''), '2026'],
  ])('moves the %s by %i in %j to "%s"', (part, by, parts, text) => {
    expect(stepPart(part, parts, by, TODAY)).toBe(text)
  })
})

describe('pastedDate', () => {
  const german: DatePart[] = ['day', 'month', 'year']
  const english: DatePart[] = ['month', 'day', 'year']

  it.each<[string, DatePart[], ReturnType<typeof typed>]>([
    ['29.02.2028', german, typed('29', '02', '2028')],
    [' 1. 2. 2028\n', german, typed('1', '2', '2028')],
    ['02/29/2028', english, typed('29', '02', '2028')],
    ['2028-02-29', english, typed('29', '02', '2028')],
    ['31.04.2027', german, typed('31', '04', '2027')],
    ['29.02.28', german, typed('29', '02', '28')],
  ])('takes "%s" in the order %j', (text, order, parts) => {
    expect(pastedDate(text, order)).toEqual(parts)
  })

  it.each(['', 'next Tuesday', '32.01.2028', '29.13.2028', '29.02', '2028-02-29T10:00', '00.02.2028', '290.2.2028'])('takes nothing from "%s"', (text) => {
    expect(pastedDate(text, german)).toBeUndefined()
  })
})
