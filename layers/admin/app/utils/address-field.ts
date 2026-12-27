import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { isFieldVisible } from './kestrel'

/** The key of the first address field a person can be led to: one the form shows and the person may change. */
export function addressFieldOf(
  fields: Record<string, SerializedField>,
  values: Record<string, unknown>,
  canWrite: boolean,
): string | undefined {
  if (!canWrite) return undefined
  return Object.keys(fields).find((key) => fields[key]?.type === 'slug' && isFieldVisible(fields[key], values))
}
