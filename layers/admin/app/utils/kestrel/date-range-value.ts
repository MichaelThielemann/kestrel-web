import { parseDate } from '@internationalized/date'
import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { formatFieldDateRange } from '#kestrel-core/app/utils/field-date'
import { isoToStored, storedToIso } from './datetime-value'
import { isEmptyValue } from './empty-value'

/** A stored range: both ends in milliseconds since the epoch, or as `HH:mm` in mode `time`; `null` for an open end. */
export interface DateRange {
  from: number | string | null
  to: number | string | null
}

/** The picker text of both ends: `YYYY-MM-DD` for `date`, `YYYY-MM-DDTHH:mm` for `datetime`, `HH:mm` for `time`. */
export interface DateRangeText {
  from: string | null
  to: string | null
}

export type DateRangeMode = 'datetime' | 'date' | 'time'

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/

function isEnd(value: unknown, mode: DateRangeMode): boolean {
  if (value === null) return true
  return mode === 'time' ? typeof value === 'string' && TIME_OF_DAY.test(value) : typeof value === 'number' && Number.isFinite(value)
}

/** Whether `value` is an object with the two ends, each `null` or a finite number (a `HH:mm` text in mode `time`). */
export function isDateRange(value: unknown, mode: DateRangeMode): value is DateRange {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return isEnd(Reflect.get(value, 'from'), mode) && isEnd(Reflect.get(value, 'to'), mode)
}

function dateRangeOf(value: unknown, mode: DateRangeMode): DateRange {
  return isDateRange(value, mode) ? { from: value.from, to: value.to } : { from: null, to: null }
}

/** The mode of the field's options; anything but `date` and `time` is `datetime`. */
export function dateRangeMode(field: FieldDef): DateRangeMode {
  const mode = fieldIs(field, 'dateRange') ? field.options?.mode : undefined
  return mode === 'date' || mode === 'time' ? mode : 'datetime'
}

const msOf = (end: number | string | null): number | null => (typeof end === 'number' ? end : null)

function endOfDay(iso: string, zone: string | null): number | null {
  if (zone === null) {
    const next = Date.parse(`${iso}T00:00`)
    if (Number.isNaN(next)) return null
    const day = new Date(next)
    day.setDate(day.getDate() + 1)
    return day.getTime() - 1
  }
  try {
    return parseDate(iso).add({ days: 1 }).toDate(zone).getTime() - 1
  } catch {
    return null
  }
}

/** The picker text of a stored range in `zone`, or in the runtime's zone for `null`; mode `time` needs no zone. */
export function dateRangeToText(value: unknown, mode: DateRangeMode, zone: string | null): DateRangeText {
  const range = dateRangeOf(value, mode)
  if (mode === 'time') return { from: typeof range.from === 'string' ? range.from : null, to: typeof range.to === 'string' ? range.to : null }
  return { from: storedToIso(msOf(range.from), mode, zone), to: storedToIso(msOf(range.to), mode, zone) }
}

/**
 * The stored range for the picker text, read in `zone`. Without time From is the first and To the last millisecond of
 * its day. An end whose text is the text of `current` keeps its stored value, so an untouched end never shifts.
 */
export function textToDateRange(text: DateRangeText, mode: DateRangeMode, zone: string | null, current: unknown): DateRange {
  if (mode === 'time') return { from: text.from?.slice(0, 5) || null, to: text.to?.slice(0, 5) || null }
  const before = dateRangeOf(current, mode)
  const shown = dateRangeToText(before, mode, zone)
  const same = (next: string | null, was: string | null) => (next?.slice(0, 16) ?? null) === was
  const from = same(text.from, shown.from) ? before.from : isoToStored(text.from?.slice(0, 16), mode, zone)
  const to = same(text.to, shown.to) ? before.to : !text.to ? null : mode === 'date' ? endOfDay(text.to.slice(0, 10), zone) : isoToStored(text.to.slice(0, 16), mode, zone)
  return { from, to }
}

/** The problem of a range value: `required` asks for both ends; To may not lie before From, and in mode `time` it must lie after it. */
export function dateRangeProblem(value: unknown, required: boolean, mode: DateRangeMode): 'required' | 'bothEnds' | 'order' | 'invalid' | null {
  if (isEmptyValue(value)) return required ? 'required' : null
  if (!isDateRange(value, mode)) return 'invalid'
  const { from, to } = value
  if (from === null && to === null) return required ? 'required' : null
  if (from === null || to === null) return required ? 'bothEnds' : null
  const before = typeof from === 'number' && typeof to === 'number' ? to < from : String(to) < String(from)
  return before ? 'order' : null
}

/** A range as text in `lang`, in `zone` or, for `null`, in the runtime's zone the field enters it in; empty without a readable end. */
export function dateRangeDisplay(value: unknown, lang: string, mode: DateRangeMode, zone: string | null): string {
  return formatFieldDateRange(value, lang, mode, undefined, zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
}

const MINUTE = 60_000
const DAY = 86_400_000

function minutesOfDay(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

function unit(lang: string, unit: 'day' | 'hour' | 'minute', value: number): string {
  return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: unit === 'day' ? 'long' : 'short' }).format(value)
}

/**
 * How long a range lasts, in `lang`: whole days in mode `date` ("5 days"), otherwise days, hours and minutes
 * ("8 hr 30 min"). `null` unless both ends are set and To lies after From.
 */
export function dateRangeDuration(value: unknown, lang: string, mode: DateRangeMode): string | null {
  if (!isDateRange(value, mode) || value.from === null || value.to === null || dateRangeProblem(value, false, mode) !== null) return null
  const { from, to } = value
  if (mode === 'date') {
    const days = Math.round((Number(to) + 1 - Number(from)) / DAY)
    return days > 0 ? unit(lang, 'day', days) : null
  }
  const minutes = typeof from === 'string' && typeof to === 'string' ? minutesOfDay(to) - minutesOfDay(from) : Math.round((Number(to) - Number(from)) / MINUTE)
  if (minutes <= 0) return null
  const parts: string[] = []
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) parts.push(unit(lang, 'day', days))
  if (hours > 0) parts.push(unit(lang, 'hour', hours))
  if (minutes % 60 > 0) parts.push(unit(lang, 'minute', minutes % 60))
  return parts.join(' ')
}
