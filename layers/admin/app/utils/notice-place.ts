import type { Translate } from '../actions/types'

/** A place a notice above the editor's form names and leads to. */
export interface NoticePlace {
  key: string
  /** The place in the words of the admin. */
  where: string
}

/** What is missing at several places, for the texts that name it: files, entries or, where both are, `any`. */
export function missingKind(kinds: readonly ('file' | 'entry')[]): 'file' | 'entry' | 'any' {
  const [first = 'any'] = kinds
  return kinds.every((kind) => kind === first) ? first : 'any'
}

/** The step that brings the hidden places among `places` on screen; undefined where none is hidden. */
export function hiddenFix(t: Translate, lang: string, places: readonly { hiddenBy?: readonly string[] }[]): string | undefined {
  const fields = [...new Set(places.flatMap((place) => place.hiddenBy ?? []))].map((name) => t('editor.limit.fieldName', { name }))
  return fields.length === 0 ? undefined : t('editor.places.fix.hidden', { fields: new Intl.ListFormat(lang, { type: 'conjunction' }).format(fields) })
}
