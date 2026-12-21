/** The primary-language values shown read-only beside the fields of a translation, and how one of them is taken over. */
export interface FieldSource {
  /** The language the values are written in. */
  locale: string
  /** The values by field name. */
  values: Record<string, unknown>
  /** Writes the source's value of the field `name` into the form. */
  copy: (name: string) => void
}
