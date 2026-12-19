import { fromDate, parseDate, parseDateTime } from '@internationalized/date'
import type { DatetimeFieldOptions } from '#kestrel-core/app/utils/field-factories'
import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'

type DatetimePrecision = NonNullable<DatetimeFieldOptions['precision']>

const pad = (n: number) => String(n).padStart(2, '0')

interface Parts { year: number, month: number, day: number, hour: number, minute: number }

function partsIn(ms: number, zone: string | null): Parts {
  if (zone === null) {
    const d = new Date(ms)
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() }
  }
  const z = fromDate(new Date(ms), zone)
  return { year: z.year, month: z.month, day: z.day, hour: z.hour, minute: z.minute }
}

/** The picker text for a stored value (`YYYY-MM-DD`, `HH:mm` or `YYYY-MM-DDTHH:mm`) in `zone`, or in the runtime's zone for `null`. */
export function storedToIso(ms: unknown, precision: DatetimePrecision, zone: string | null): string | null {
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
  if (precision === 'time') return time
  return `${date}T${time}`
}

function localMs(iso: string, precision: DatetimePrecision): number | null {
  const parsed = Date.parse(precision === 'time' ? `1970-01-01T${iso}` : precision === 'date' ? `${iso}T00:00` : iso)
  return Number.isNaN(parsed) ? null : parsed
}

/** The stored milliseconds for a picker text read in `zone`, or in the runtime's zone for `null`; a time is that time on the first day of the epoch. */
export function isoToStored(iso: string | null | undefined, precision: DatetimePrecision, zone: string | null): number | null {
  if (!iso) return null
  if (zone === null) return localMs(iso, precision)
  try {
    const value = precision === 'date' ? parseDate(iso) : parseDateTime(precision === 'time' ? `1970-01-01T${iso}` : iso)
    return value.toDate(zone).getTime()
  } catch {
    return null
  }
}

/** Whether `fields`, the fields of a repeater among them, hold a date field that reads and writes in the site time zone. */
export function hasDatetimeField(fields: Record<string, FieldDef>): boolean {
  return Object.values(fields).some((field) =>
    field.type === 'datetime' || (fieldIs(field, 'dateRange') && field.options?.mode !== 'time') || field.storageType === 'datetime' || (fieldIs(field, 'repeater') && hasDatetimeField(field.options.fields)))
}
