import { useSchema } from '#kestrel-admin/composables/useSchema'

/** Whether the account sees a member of a media item or of an account whole and may change it: every one unless a field grant keeps it to some. A request must leave out the others, even an empty one. */
export function useSeenFields() {
  const { schema } = useSchema()
  return {
    seesMediaField: (field: string): boolean => schema.value?.mediaFields?.includes(field) ?? true,
    seesUserField: (field: string): boolean => schema.value?.userFields?.includes(field) ?? true,
  }
}
