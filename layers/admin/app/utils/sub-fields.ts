import type { SerializedField } from '#kestrel-admin/types/kestrel'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The fields of the rows of a repeater `field`; none for any other field. */
export function subFieldsOf(field: Pick<SerializedField, 'options'> | undefined): Record<string, SerializedField> {
  const raw: unknown = field?.options?.fields
  return isRecord(raw)
    ? Object.fromEntries(
        Object.entries(raw).filter(
          (entry): entry is [string, SerializedField] => isRecord(entry[1]) && typeof entry[1].type === 'string',
        ),
      )
    : {}
}
