const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const WEEK = 7 * DAY

export type SavedAgo =
  | { kind: 'moment' }
  | { kind: 'ago'; text: string }
  | { kind: 'date' }

/**
 * How long ago a record was stored, in the coarse steps an editor reads at a glance: under a minute is a moment,
 * up to a week it counts minutes, hours and days in the short form of the language, and anything older is a date.
 * A time in the future, as a clock that runs ahead of the server's gives, counts as a moment.
 */
export function savedAgo(at: number, now: number, lang: string): SavedAgo {
  const age = Math.max(0, now - at)
  if (age < MINUTE) return { kind: 'moment' }
  if (age >= WEEK) return { kind: 'date' }
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'always', style: 'short' })
  if (age < HOUR) return { kind: 'ago', text: rtf.format(-Math.floor(age / MINUTE), 'minute') }
  if (age < DAY) return { kind: 'ago', text: rtf.format(-Math.floor(age / HOUR), 'hour') }
  return { kind: 'ago', text: rtf.format(-Math.floor(age / DAY), 'day') }
}
