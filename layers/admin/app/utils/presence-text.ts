import type { Translate } from '../actions/types'
import { visibleName } from './corrections'

/** The accessible name of the mark on a row: the entry and who has it open, `''` without anyone. */
export function editingRowText(t: Translate, lang: string, title: string, names: readonly string[]): string {
  return names.length === 0 ? '' : t('presence.editingRow', { title, names: listed(lang, names) })
}

function listed(lang: string, names: readonly string[]): string {
  return new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(names.map(visibleName))
}

/** The sentence naming the other people who have the record open, `''` without any; the names stay as stored but for their control characters, joined the way the admin language lists them. */
export function presenceText(t: Translate, lang: string, names: readonly string[]): string {
  if (names.length === 0) return ''
  return t('presence.alsoEditing', { names: listed(lang, names) })
}

/** The sentence naming who has an entry open, for the mark on its row, `''` without anyone. */
export function editingText(t: Translate, lang: string, names: readonly string[]): string {
  return names.length === 0 ? '' : t('presence.editing', { names: listed(lang, names) })
}
