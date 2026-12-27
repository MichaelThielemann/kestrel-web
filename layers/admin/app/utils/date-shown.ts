import { isoToDate, type IsoPrecision } from './iso-date'

/** The text a read-only date shows for a `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` value, written in the order of `locale`; empty without a value. */
export function shownDate(iso: string | null | undefined, precision: IsoPrecision, locale: string): string {
  const value = isoToDate(iso, precision)
  if (!value) return ''
  const time: Intl.DateTimeFormatOptions =
    precision === 'datetime' ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : {}
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...time,
    timeZone: 'UTC',
  }).format(value.toDate('UTC'))
}
