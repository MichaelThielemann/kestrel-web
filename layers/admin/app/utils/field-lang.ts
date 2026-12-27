import type { FieldDef } from '#kestrel-admin/types/kestrel'

/** The `lang` of an input that holds text of the edited content: the edited locale, or nothing for a field whose value is shared by all locales. */
export function contentLang(field: Pick<FieldDef, 'localized'>, locale: string): string | undefined {
  return field.localized ? locale : undefined
}

/** The sub-fields of a localized parent: their values are stored per locale with it, so they count as localized too. */
export function localizedSubFields(
  fields: Record<string, FieldDef>,
  localized: boolean | undefined,
): Record<string, FieldDef> {
  if (!localized) return fields
  return Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, { ...field, localized: true }]))
}
