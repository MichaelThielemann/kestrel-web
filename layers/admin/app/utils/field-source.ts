/** What a field left empty in a translation is saved as, and the way back to a text never entered there. */
export interface EmptyTranslation {
  /** The value the next save leaves stored; `undefined` for a field whose stored value the website never looks at, or while the translation is being created. */
  saved: (name: string) => { value: unknown } | undefined
  /** Whether the website shows the default language's content where the field `name` holds `null` in this language. */
  fallsBack: (name: string) => boolean
  /** Whether the default language is published, so that the website takes content from it; `undefined` where the account does not see the status. */
  published: () => boolean | undefined
  /** Sends an empty field back to `null`, as an undo step of its own. */
  unset: (name: string) => void
}

/**
 * What the website shows while a field that takes the default language's content stays empty: that content, nothing
 * until that language is published, or nothing at all.
 */
export type EmptyShows = 'source' | 'unpublished' | 'nothing'

/** The {@link EmptyShows} of an empty field; `undefined` where there is nothing to say of it. */
export function emptyOutcome(empty: EmptyTranslation, name: string): EmptyShows | undefined {
  const saved = empty.saved(name)
  const published = empty.published()
  if (!saved || published === undefined || !empty.fallsBack(name)) return undefined
  if (saved.value !== null && saved.value !== undefined) return 'nothing'
  return published ? 'source' : 'unpublished'
}

/** The primary-language values shown read-only beside the fields of a translation, and how one of them is taken over. */
export interface FieldSource {
  /** The language the values are written in. */
  locale: string
  /** The values by field name. */
  values: Record<string, unknown>
  /** Writes the source's value of the field `name` into the form. */
  copy: (name: string) => void
  /** Present where the form says what an empty field shows on the website. */
  empty?: EmptyTranslation
}
