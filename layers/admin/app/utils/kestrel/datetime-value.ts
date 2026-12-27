import { fromDate, parseDate, parseDateTime } from '@internationalized/date'
import type { DatetimeFieldOptions } from '#kestrel-core/app/utils/field-factories'
import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { zoneFieldName } from './zone-field'
import { textOf } from '#kestrel-core/text-of'

type DatetimePrecision = NonNullable<DatetimeFieldOptions['precision']>

/** The precision a date field enters its value in: its `precision` option, `datetime` without one. */
export function datetimePrecision(field: FieldDef): DatetimePrecision {
  return (fieldIs(field, 'datetime') ? field.options?.precision : undefined) ?? 'datetime'
}

/** Whether the field enters a point in time: a `datetime` field or a declared type stored as a date. */
export function isDatetimeField(field: FieldDef): boolean {
  return field.type === 'datetime' || field.storageType === 'datetime'
}

const pad = (n: number) => String(n).padStart(2, '0')

interface Parts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

function partsIn(ms: number, zone: string): Parts {
  const z = fromDate(new Date(ms), zone)
  return { year: z.year, month: z.month, day: z.day, hour: z.hour, minute: z.minute }
}

/** The picker text for a stored value (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`) in `zone`. */
export function storedToIso(ms: unknown, precision: DatetimePrecision, zone: string): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null
  let p: Parts
  try {
    p = partsIn(ms, zone)
  } catch {
    return null
  }
  const date = `${p.year}-${pad(p.month)}-${pad(p.day)}`
  const time = `${pad(p.hour)}:${pad(p.minute)}`
  if (precision === 'date') return date
  return `${date}T${time}`
}

/** The stored milliseconds for a picker text read in `zone`. */
export function isoToStored(iso: string | null | undefined, precision: DatetimePrecision, zone: string): number | null {
  if (!iso) return null
  try {
    const value = precision === 'date' ? parseDate(iso) : parseDateTime(iso)
    return value.toDate(zone).getTime()
  } catch {
    return null
  }
}

/** Whether `field` is a date field that reads and writes in the site time zone: one without a `zoneField`. */
export function readsSiteZone(field: FieldDef): boolean {
  return (
    (isDatetimeField(field) || (fieldIs(field, 'dateRange') && field.options?.mode !== 'time')) &&
    zoneFieldName(field) === undefined
  )
}

/** Whether `fields`, the fields of a repeater among them, hold a date field that reads and writes in the site time zone. */
export function hasDatetimeField(fields: Record<string, FieldDef>): boolean {
  return Object.values(fields).some(
    (field) => readsSiteZone(field) || (fieldIs(field, 'repeater') && hasDatetimeField(field.options.fields)),
  )
}

const STORED_TEXT_MAX = 80

/** Plain text for a stored datetime value that is not a finite number, cut to a length that fits a notice. */
export function storedValueText(value: unknown): string {
  const text = typeof value === 'object' ? JSON.stringify(value) : textOf(value)
  return text.length > STORED_TEXT_MAX ? `${text.slice(0, STORED_TEXT_MAX)}…` : text
}
