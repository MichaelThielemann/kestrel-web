import type { InsightsBootWarning } from '#kestrel-admin/types/api'

export interface BootWarningField {
  key: string
  label: string | null
  value: string
}

const KNOWN_FIELD_ORDER = ['module', 'check', 'pipeline', 'event', 'step', 'key']

const OWN_PLACE = ['code', 'message', 'hint', 'note']

/**
 * The context fields of a boot warning besides `code`, `message`, `hint` and `note`: the fields the admin knows a
 * translated label for, in a fixed order, followed by any other field alphabetically with no label.
 */
export function contextFields(warning: InsightsBootWarning): BootWarningField[] {
  const known = KNOWN_FIELD_ORDER.filter((key) => key in warning).map((key) => ({
    key,
    label: `insights.bootWarnings.field.${key}`,
    value: String(warning[key]),
  }))
  const unknown = Object.keys(warning)
    .filter((key) => !OWN_PLACE.includes(key) && !KNOWN_FIELD_ORDER.includes(key))
    .sort()
    .map((key) => ({ key, label: null, value: String(warning[key]) }))
  return [...known, ...unknown]
}
