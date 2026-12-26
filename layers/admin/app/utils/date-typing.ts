import { CalendarDate, endOfMonth, type DateValue } from '@internationalized/date'

/** A part of a date that is typed on its own. */
export type DatePart = 'day' | 'month' | 'year'

/** The digits that stand in the parts of a date field; empty text for an empty part. */
export type TypedDate = Readonly<Record<DatePart, string>>

/** Why typed parts make no date: some are missing or the year has fewer than four digits, or the month has no such day. */
export type DateProblem = 'partial' | 'noSuchDay'

const LENGTH: Readonly<Record<DatePart, number>> = { day: 2, month: 2, year: 4 }
const LARGEST: Readonly<Record<DatePart, number>> = { day: 31, month: 12, year: 9999 }
const LEAP_YEAR = 2000

/** Whether `part` names a part of a date. */
export const isDatePart = (part: string | undefined): part is DatePart => part !== undefined && part in LENGTH

/** The parts of `date`, all empty without one. */
export function partsOfDate(date: DateValue | undefined): TypedDate {
  return { day: String(date?.day ?? ''), month: String(date?.month ?? ''), year: date ? String(date.year).padStart(LENGTH.year, '0') : '' }
}

/** The last day of the typed month, 29 for a February without a year and 31 without a month. */
export function lastDayOf({ month, year }: TypedDate): number {
  return Number(month) ? endOfMonth(new CalendarDate(Number(year) || LEAP_YEAR, Number(month), 1)).day : LARGEST.day
}

/** The date the parts make, `undefined` when all are empty, or why they make none. */
export function readTypedDate(typed: TypedDate): { date: CalendarDate | undefined, problem: null } | { date?: undefined, problem: DateProblem } {
  const { day, month, year } = typed
  if (day + month + year === '') return { date: undefined, problem: null }
  if (!Number(day) || !Number(month) || !Number(year) || year.length < LENGTH.year) return { problem: 'partial' }
  if (Number(day) > lastDayOf(typed)) return { problem: 'noSuchDay' }
  return { date: new CalendarDate(Number(year), Number(month), Number(day)), problem: null }
}

/** What a part holds once `digit` is typed after `before`, and whether no further digit fits. A digit that does not fit starts the part again. */
export function typeDigit(part: DatePart, before: string, digit: string): { text: string, full: boolean } {
  const longer = before + digit
  const text = longer.length > LENGTH[part] || Number(longer) > LARGEST[part] ? digit : longer
  return { text, full: text.length === LENGTH[part] || Number(`${text}0`) > LARGEST[part] }
}

/** What a part holds after an arrow key: the value of `today` in an empty part, otherwise the next one, a day within its month. */
export function stepPart(part: DatePart, typed: TypedDate, by: 1 | -1, today: DateValue): string {
  const before = Number(typed[part])
  if (!before) return partsOfDate(today)[part]
  const last = part === 'day' ? lastDayOf(typed) : LARGEST[part]
  const next = Math.min(before + by, before > last ? last : Infinity)
  return String(next < 1 ? last : next > last ? 1 : next).padStart(part === 'year' ? LENGTH.year : 1, '0')
}

/** The parts of a pasted date, written as `YYYY-MM-DD` or in `order`; `undefined` for any other text. */
export function pastedDate(text: string, order: readonly DatePart[]): TypedDate | undefined {
  const written = /^(\d{1,4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,4})$/.exec(text.trim())?.slice(1)
  if (!written) return undefined
  const parts = written[0]?.length === LENGTH.year ? (['year', 'month', 'day'] as const) : order
  const typed = { day: '', month: '', year: '', ...Object.fromEntries(parts.map((part, at) => [part, written[at] ?? ''])) }
  return parts.every((part) => typed[part].length <= LENGTH[part] && Number(typed[part]) > 0 && Number(typed[part]) <= LARGEST[part]) ? typed : undefined
}
