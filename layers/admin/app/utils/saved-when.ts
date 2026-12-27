import { savedAgo } from './saved-ago'
import type { Translate } from '../actions/types'

/** The sentence saying how long ago a save at `at` was, seen at `now`, in the admin language. */
export function savedWhenText(
  t: Translate,
  lang: string,
  formatDate: (at: number) => string,
  at: number,
  now: number,
): string {
  const ago = savedAgo(at, now, lang)
  if (ago.kind === 'moment') return t('editorStatus.word.savedMoment')
  if (ago.kind === 'ago') return t('editorStatus.word.savedAgo', { time: ago.text })
  return t('editorStatus.word.savedOn', { date: formatDate(at) })
}
