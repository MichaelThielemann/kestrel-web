import type { Translate } from '../actions/types'

/** The sentence naming the other people who have the record open, `''` without any; the names stay as stored, joined the way the admin language lists them. */
export function presenceText(t: Translate, lang: string, names: readonly string[]): string {
  if (names.length === 0) return ''
  return t('presence.alsoEditing', { names: new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(names) })
}
