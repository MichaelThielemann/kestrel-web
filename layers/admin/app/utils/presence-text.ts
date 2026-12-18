import type { Translate } from '../actions/types'

/** The sentence naming the people who have the record open, `''` without any: one or several names joined the way the admin language lists them. */
export function presenceText(t: Translate, lang: string, names: readonly string[], collection: string): string {
  if (names.length === 0) return ''
  const list = new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(names)
  const kind = collection === 'pages' ? 'page' : 'entry'
  return t(`presence.${kind}_${names.length === 1 ? 'one' : 'other'}`, { names: list })
}
