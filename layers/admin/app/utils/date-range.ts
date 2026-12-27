import { toCalendarDate, type CalendarDate, type DateValue } from '@internationalized/date'
import type { TypedDate } from './date-typing'
import { isoToDate, type IsoPrecision } from './iso-date'

/** One end of a date range. */
export type RangeEnd = 'from' | 'to'

/** The value of a date range picker: local ISO text per end, `null` for an empty end. */
export interface DateRangeValue {
  from: string | null
  to: string | null
}

/** The days of both ends of a range. */
export interface RangeDays {
  from?: CalendarDate
  to?: CalendarDate
}

/** How a calendar day relates to a range. */
export interface RangeMarks {
  start: boolean
  end: boolean
  between: boolean
}

/** Reads `null`, `undefined` or a partial value as a range with both ends set or `null`. */
export function normalizeRange(value: Partial<DateRangeValue> | null | undefined): DateRangeValue {
  return { from: value?.from || null, to: value?.to || null }
}

/** The calendar day of an ISO text, or `undefined` when it is empty or no date of the precision. */
export function dayOf(iso: string | null | undefined, precision: IsoPrecision): CalendarDate | undefined {
  const value = isoToDate(iso, precision)
  return value ? toCalendarDate(value) : undefined
}

/** Whether `day` starts, ends or lies inside the range; a range whose end is before its start has no days between. */
export function rangeMarks(day: DateValue, days: RangeDays): RangeMarks {
  const date = toCalendarDate(day)
  const start = !!days.from && date.compare(days.from) === 0
  const end = !!days.to && date.compare(days.to) === 0
  const between = !!days.from && !!days.to && date.compare(days.from) > 0 && date.compare(days.to) < 0
  return { start, end, between }
}

/** The time an end takes when only its day is picked: the start of the day for `from`, its last minute for `to`. */
export function defaultTime(end: RangeEnd): string {
  return end === 'from' ? '00:00' : '23:59'
}

/** A date and a time as a picker holds them while they make no value; `typed` are the parts of a date that make none, `rejected` is a typed text that is no time. */
export interface HeldClock {
  date: string | null
  typed?: TypedDate | null
  time: string | null
  rejected: string | null
}

/** What a held date and time read as, to be shown to the person who typed them; `typed` is the text of parts that make no date. */
export const heldClockText = ({ date, time, rejected }: HeldClock, typed: string | null = null): string =>
  [typed ?? date, rejected ?? time].filter(Boolean).join(' ')
