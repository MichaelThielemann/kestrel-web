import type { Translate } from '../actions/types'
import { formatCount } from './count-format'
import { pluralRule } from './validation-text'

/** The line a dialog has about chosen files the library does not show: `elsewhere` of `total`; none where it shows them all. */
export function filesElsewhere(t: Translate, lang: string, elsewhere: number, total: number): string[] {
  if (elsewhere === 0) return []
  if (total === 1) return [t('media.facts.elsewhere_single')]
  if (elsewhere === total) return [t('media.facts.elsewhereAll', { total: formatCount(total, lang) })]
  return [
    t(`media.facts.elsewhere_${pluralRule(lang, elsewhere)}`, {
      n: formatCount(elsewhere, lang),
      total: formatCount(total, lang),
    }),
  ]
}
