import type { InjectionKey, Ref } from 'vue'
import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { isKnownZone } from '../time-zones'
import { datetimePrecision, isoToStored, storedToIso } from './datetime-value'
import { dateRangeMode, dateRangeToText, isDateRange, textToDateRange } from './date-range-value'

/** The `zoneField` a `datetime` or `dateRange` field names, `undefined` when it names none or is a range of times of day. */
export function zoneFieldName(field: FieldDef): string | undefined {
  const name: unknown =
    fieldIs(field, 'datetime') || (fieldIs(field, 'dateRange') && field.options?.mode !== 'time')
      ? field.options?.zoneField
      : undefined
  return typeof name === 'string' && name !== '' ? name : undefined
}

/** The fields of `fields` that a date field of `fields` takes its zone from: each is of type `timeZone`, and the admin shows it inside the date control. */
export function zoneFieldsOf(fields: Record<string, FieldDef>): Set<string> {
  const names = new Set<string>()
  for (const field of Object.values(fields)) {
    const name = zoneFieldName(field)
    if (name !== undefined && fields[name]?.type === 'timeZone') names.add(name)
  }
  return names
}

/** Whether the date fields of the form that read the site time zone name it in their own help, as they do in a form that also has a field for the time zone; the outermost field layout decides. */
export const siteZoneInHelpKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('kestrel-site-zone-in-help')

/**
 * The zone a date field is entered and shown in: the stored zone when this runtime knows it, else the site time zone.
 * `null` when none is usable: a required zone is not chosen yet, or the site has no zone.
 */
export function dateZoneName(stored: string | null, required: boolean, siteName: string | null): string | null {
  if (stored !== null && isKnownZone(stored)) return stored
  return required && stored === null ? null : siteName
}

/** The stored `value` of the date field `field` with the clock time it shows in `from` kept and read in `to`; `value` itself when nothing can be moved. */
export function moveDateToZone(field: FieldDef, value: unknown, from: string, to: string): unknown {
  if (from === to) return value
  if (fieldIs(field, 'datetime')) {
    const precision = datetimePrecision(field)
    const wallClock = storedToIso(value, precision, from)
    return wallClock === null ? value : isoToStored(wallClock, precision, to)
  }
  const mode = dateRangeMode(field)
  return isDateRange(value, mode) ? textToDateRange(dateRangeToText(value, mode, from), mode, to, undefined) : value
}

/** The point in time a date field holds, for the offset a zone has on that day: a range gives its start, else its end. */
export function dateInstantOf(field: FieldDef, value: unknown): number | undefined {
  if (fieldIs(field, 'datetime')) return typeof value === 'number' && Number.isFinite(value) ? value : undefined
  const mode = dateRangeMode(field)
  if (mode === 'time' || !isDateRange(value, mode)) return undefined
  const instant = value.from ?? value.to
  return typeof instant === 'number' ? instant : undefined
}
