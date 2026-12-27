import type { SerializedField } from './app/types/kestrel'
import { isEmptyValue } from './empty-value'

/**
 * Whether the default of a block prop is a value its field accepts when it is required, so a stored block may lack the
 * prop: a default that is not empty and, for a date range, has both ends.
 */
export function defaultFillsRequired(field: Pick<SerializedField, 'type' | 'default'>): boolean {
  const value = field.default
  if (isEmptyValue(value)) return false
  if (field.type !== 'dateRange') return true
  return (
    typeof value === 'object' &&
    value !== null &&
    'from' in value &&
    'to' in value &&
    !isEmptyValue(value.from) &&
    !isEmptyValue(value.to)
  )
}
