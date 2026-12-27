import { TIME_OF_DAY_PATTERN } from '../../field-type-names'
import { isKnownTimeZone, timeZoneSetting } from '../../time-zone'
import type { DatetimeFieldOptions } from './field-factories'

/**
 * The site time zone from `runtimeConfig.public.kestrelTimeZone` (`NUXT_PUBLIC_KESTREL_TIME_ZONE`): `unset` for an
 * empty value, `set` with its name, or `unknown` with its name when this runtime's time-zone data does not know it.
 */
export type SiteTimeZone = { state: 'unset' } | { state: 'set'; name: string } | { state: 'unknown'; name: string }

const reported = new Set<string>()

function readTimeZone(value: unknown, source: string): SiteTimeZone {
  const name = timeZoneSetting(value)
  if (name === '') return { state: 'unset' }
  if (isKnownTimeZone(name)) return { state: 'set', name }
  if (!reported.has(name)) {
    reported.add(name)
    console.error(
      `kestrel: the time zone ${JSON.stringify(name)} (${source}) is unknown to this runtime; field dates are formatted in UTC and the admin's date fields take no input`,
    )
  }
  return { state: 'unknown', name }
}

/** Reads the site time zone from the app's runtime config; a name this runtime does not know is reported once with `console.error`. */
export function siteTimeZone(): SiteTimeZone {
  return readTimeZone(useRuntimeConfig().public.kestrelTimeZone, 'runtimeConfig.public.kestrelTimeZone')
}

const FORMATS: Record<NonNullable<DatetimeFieldOptions['precision']> | 'time', Intl.DateTimeFormatOptions> = {
  date: { dateStyle: 'medium' },
  datetime: { dateStyle: 'medium', timeStyle: 'short' },
  time: { timeStyle: 'short' },
}

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(locale, options)
  } catch {
    return new Intl.DateTimeFormat('en', options)
  }
}

/**
 * A `datetimeField` value written in `locale` and in the site time zone, so that the server render, a static export
 * and the browser show the same day and time. Without a site time zone, or with one this runtime does not know, it
 * formats in UTC. `options` replace the default format of the precision except for `timeZone`. `timeZone` names the
 * zone in place of the app's runtime config, for a caller outside a Nuxt app context such as a server route or a
 * script, and is where a field with a `zoneField` passes its zone: `doc.zone ?? undefined`. A value that is not a
 * finite number gives an empty string.
 */
export function formatFieldDate(
  ms: unknown,
  locale: string,
  precision: NonNullable<DatetimeFieldOptions['precision']> = 'datetime',
  options?: Intl.DateTimeFormatOptions,
  timeZone?: string,
): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
  const zone =
    timeZone === undefined ? siteTimeZone() : readTimeZone(timeZone, 'the timeZone argument of formatFieldDate')
  return formatter(locale, {
    ...(options ?? FORMATS[precision]),
    timeZone: zone.state === 'set' ? zone.name : 'UTC',
  }).format(ms)
}

const TIME_OF_DAY = new RegExp(TIME_OF_DAY_PATTERN)

/**
 * A `timeField` value written in `locale`: `13:30` as "13:30" or "1:30 PM". The time has no date and no time zone, so
 * no zone ever shifts it. `options` replace the default format (`timeStyle: "short"`) except for `timeZone`. A value
 * that is not an `HH:mm` text gives an empty string.
 */
export function formatFieldTime(value: unknown, locale: string, options?: Intl.DateTimeFormatOptions): string {
  if (typeof value !== 'string' || !TIME_OF_DAY.test(value)) return ''
  return formatter(locale, { ...(options ?? FORMATS.time), timeZone: 'UTC' }).format(
    Date.UTC(1970, 0, 1, Number(value.slice(0, 2)), Number(value.slice(3))),
  )
}

function rangeEnd(value: object, end: 'from' | 'to', mode: 'date' | 'datetime' | 'time'): number | null {
  const raw: unknown = Reflect.get(value, end)
  if (mode !== 'time') return typeof raw === 'number' && Number.isFinite(raw) ? raw : null
  return typeof raw === 'string' && TIME_OF_DAY.test(raw)
    ? Date.UTC(1970, 0, 1, Number(raw.slice(0, 2)), Number(raw.slice(3)))
    : null
}

/**
 * A `dateRangeField` value written in `locale`: both ends as one range (`Intl.DateTimeFormat#formatRange`, so a shared
 * month or year is written once), an open end as a dash (`24 Nov 2026 –`, `– 28 Nov 2026`). `mode` is the field's
 * mode. `datetime` and `date` are written in the site time zone as `formatFieldDate` writes one date; `time` writes the
 * stored `HH:mm` times as they are, without any time zone. `options` replace the default format of the mode except for
 * `timeZone`, which names the zone in place of the app's runtime config as in `formatFieldDate`. A value with no
 * readable end gives an empty string.
 */
export function formatFieldDateRange(
  value: unknown,
  locale: string,
  mode: 'date' | 'datetime' | 'time' = 'datetime',
  options?: Intl.DateTimeFormatOptions,
  timeZone?: string,
): string {
  if (typeof value !== 'object' || value === null) return ''
  const from = rangeEnd(value, 'from', mode)
  const to = rangeEnd(value, 'to', mode)
  if (from === null && to === null) return ''
  const zone =
    mode === 'time'
      ? 'UTC'
      : zoneName(
          timeZone === undefined
            ? siteTimeZone()
            : readTimeZone(timeZone, 'the timeZone argument of formatFieldDateRange'),
        )
  const format = formatter(locale, { ...(options ?? FORMATS[mode]), timeZone: zone })
  if (from === null) return to === null ? '' : `– ${format.format(to)}`
  if (to === null) return `${format.format(from)} –`
  return to >= from ? format.formatRange(from, to) : `${format.format(from)} – ${format.format(to)}`
}

function zoneName(zone: SiteTimeZone): string {
  return zone.state === 'set' ? zone.name : 'UTC'
}
