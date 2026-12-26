import { useSchema } from '#kestrel-admin/composables/useSchema'

/** Whether the account sees a member of a media item or of an account whole and may change it: every one unless a field grant keeps it to some. A request must leave out the others, even an empty one. */
export function useSeenFields() {
  const { schema } = useSchema()
  const seesMediaField = (field: string): boolean => schema.value?.mediaFields?.includes(field) ?? true
  return {
    seesMediaField,
    /** The order files are listed in until another is chosen: the newest first, by name for an account that does not see when a file was uploaded. */
    mediaOrder: (): string => (!seesMediaField('createdAt') && seesMediaField('filename') ? 'filename' : '-createdAt'),
    seesUserField: (field: string): boolean => schema.value?.userFields?.includes(field) ?? true,
  }
}
