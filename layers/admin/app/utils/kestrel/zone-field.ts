import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'

/** The `zoneField` a `datetime` or `dateRange` field names, `undefined` when it names none or is a range of times of day. */
export function zoneFieldName(field: FieldDef): string | undefined {
  const name: unknown = fieldIs(field, 'datetime') || (fieldIs(field, 'dateRange') && field.options?.mode !== 'time') ? field.options?.zoneField : undefined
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
