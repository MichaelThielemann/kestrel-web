import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { initialValues, startValue, stripLinkResolution } from './edit-form'
import { dropEmpty, isBlank } from './revision-normalize'

/**
 * What the form holds for each field that is stored as `null`: the value a new entry starts with where that is empty
 * itself (an empty map as `default` too), else the empty value of its type, and `null` where that is a value (the first
 * choice, "No", a colour). `statusField`, the field of the workflow, keeps its start value: an entry without a status is
 * at the first one.
 */
export function emptiedValues(fields: Record<string, SerializedField>, statusField?: string): Record<string, unknown> {
  const out = initialValues(fields)
  for (const [name, field] of Object.entries(fields)) {
    if (name === statusField || isBlank(dropEmpty(out[name]))) continue
    const start = startValue(name, field)
    out[name] = isBlank(dropEmpty(start)) ? start : null
  }
  return out
}

export interface StoredValuesOptions {
  fields: Record<string, SerializedField>
  locale: string
  primaryLocale: string
  /** The field of the workflow. */
  statusField?: string
}

/** Whether the row `source`, read in `locale`, holds that language: a value in a localized field other than `statusField`, which a status change alone writes, or `_translations` naming it. */
export function storedInLocale(
  source: Record<string, unknown>,
  {
    fields,
    locale,
    primaryLocale,
    statusField,
  }: { fields: Record<string, { localized?: boolean }>; locale: string; primaryLocale: string; statusField?: string },
): boolean {
  if (Object.entries(fields).some(([name, field]) => field.localized && name !== statusField && source[name] != null))
    return true
  const translations = source._translations
  if (typeof translations !== 'object' || translations === null) return true
  const there = Object.entries(translations)
    .filter(([, translated]) => translated === true)
    .map(([name]) => name)
  return there.includes(locale) || (locale === primaryLocale && there.length === 0)
}

/**
 * The form's values for the entry `source`, read in one language, or for a new entry (`null`). A new entry, a language
 * the entry was never stored in and a field `source` does not have start with their defaults; a field stored as `null`
 * is empty. An entry whose localized fields are empty in every language counts as stored in the primary one.
 */
export function storedValues(
  source: Record<string, unknown> | null,
  options: StoredValuesOptions,
): Record<string, unknown> {
  const { fields } = options
  const out = initialValues(fields)
  if (source === null) return out
  const emptied = emptiedValues(fields, options.statusField)
  const inLocale = storedInLocale(source, options)
  for (const [name, field] of Object.entries(fields)) {
    const value = source[name]
    if (value === undefined || (value === null && field.localized && !inLocale)) continue
    out[name] = value === null ? emptied[name] : stripLinkResolution(value)
  }
  return out
}
