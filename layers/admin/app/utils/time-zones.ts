import type { FieldOption } from './field-component'

/** The value of the entry that stands for the site time zone, which a stored `null` selects. */
export const SITE_ZONE_VALUE = ''

/** Whether this runtime knows the IANA time zone `name`, aliases such as `Europe/Kiev` included. */
export function isKnownZone(name: string): boolean {
  if (name.trim() === '' || name !== name.trim() || /^[+-]/.test(name)) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: name })
    return true
  } catch {
    return false
  }
}

/** Every time zone this runtime lists, `UTC` included, in the order of `Intl.supportedValuesOf`. */
export function knownZones(): string[] {
  const listed = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  return listed.includes('UTC') ? listed : [...listed, 'UTC']
}

const offsets = new Map<string, string>()

/** The current offset of `zone` as `UTC+01:00`, `UTC` for none; an empty text when the runtime cannot tell. */
export function zoneOffset(zone: string): string {
  const known = offsets.get(zone)
  if (known !== undefined) return known
  let label: string
  try {
    const parts = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date())
    const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
    label = name.startsWith('GMT') ? `UTC${name.slice(3)}` : name
  } catch {
    label = ''
  }
  offsets.set(zone, label)
  return label
}

function readable(zone: string): string {
  return zone.replaceAll('_', ' ')
}

function region(zone: string): string | undefined {
  const slash = zone.indexOf('/')
  return slash > 0 ? zone.slice(0, slash) : undefined
}

/** The label of a zone in a list and in the closed control: the name with spaces for underscores. */
export function zoneLabel(zone: string): string {
  return readable(zone)
}

/**
 * The entries of the zone list for the search `term`: the entry of the site time zone first (`siteLabel`, none when `null`), then every
 * zone whose name contains the term, grouped by region and each with its current offset. `otherGroup` heads zones
 * without a region.
 */
export function zoneOptions(term: string, siteLabel: string | null, otherGroup: string): FieldOption[] {
  const needle = term.trim().toLowerCase().replaceAll(' ', '_')
  const options: FieldOption[] = []
  if (siteLabel !== null && (needle === '' || siteLabel.toLowerCase().includes(term.trim().toLowerCase()))) options.push({ value: SITE_ZONE_VALUE, label: siteLabel })
  for (const zone of knownZones()) {
    if (needle !== '' && !zone.toLowerCase().includes(needle)) continue
    const offset = zoneOffset(zone)
    options.push({ value: zone, label: readable(zone), group: region(zone) ?? otherGroup, ...(offset === '' ? {} : { hint: offset }) })
  }
  return options
}

/** The option that stands for the stored `zone`, found or not in the list: a zone this runtime does not know still shows its name. */
export function zoneSelection(zone: string | null, siteLabel: string): FieldOption {
  if (zone === null) return { value: SITE_ZONE_VALUE, label: siteLabel }
  const offset = zoneOffset(zone)
  return { value: zone, label: readable(zone), ...(offset === '' ? {} : { hint: offset }) }
}
