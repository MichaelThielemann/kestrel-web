import type { Translate } from '../actions/types'
import { formatCount } from './count-format'
import { pluralRule } from './validation-text'

/** What a list shows of chosen entries: how many are not among its rows, and what its marks say about who has them open. */
export interface ShownFacts {
  elsewhere: number
  /** How many shown entries others have open, and for how many entries that was not asked; absent in a list without marks. */
  open?: { seen: number; unasked: number } | undefined
}

/** What a dialog says about the entries an action is about to change, counted when it opens. */
export interface SelectionFacts extends ShownFacts {
  /** How many entries were chosen, those the action leaves as they are included. */
  chosen: number
  /** How many chosen entries have a working copy; absent where the action does not concern it. */
  copies?: number | undefined
  /** Of how many chosen entries that is not known. */
  copiesUnknown?: number | undefined
  /** The action runs in the browser although it takes a while. */
  inTab: boolean
}

export type SelectionAction = 'delete' | 'trash' | 'publish' | 'unpublish' | 'step'

export interface FactsAsked {
  action: SelectionAction
  /** The action as its button names it. */
  label: string
  facts: SelectionFacts
  /** How many of the chosen entries the action changes. */
  count: number
  /** What else there is to say about the chosen entries, such as which of them stay as they are. */
  notes: readonly string[]
}

/** What there is to say about chosen entries: one line for each fact, and the sentences that explain them. */
export function factText(
  t: Translate,
  lang: string,
  { action, label, facts, count, notes }: FactsAsked,
): { lines: string[]; details: string[] } {
  const { chosen, elsewhere, open, copies = 0, copiesUnknown = 0, inTab } = facts
  const { seen, unasked } = open ?? { seen: 0, unasked: 0 }
  const form = (n: number) => (chosen === 1 ? 'single' : pluralRule(lang, n))
  const number = (n: number) => formatCount(n, lang)
  const several = count > 0 && chosen > 1

  function whereShown(): string {
    if (elsewhere === 0) return ''
    if (count === 1) return t('list.elsewhere_single')
    if (elsewhere === count) return t('list.elsewhereAll', { total: number(count) })
    return t(`list.elsewhere_${pluralRule(lang, elsewhere)}`, { n: number(elsewhere), total: number(count) })
  }

  function whoHasThemOpen(): string {
    if (seen > 0 && unasked > 0)
      return t(`list.openBoth_${pluralRule(lang, seen)}`, { n: number(seen), unasked: number(unasked) })
    if (seen > 0) return t(`list.openElsewhere_${form(seen)}`, { n: number(seen) })
    return unasked > 0 ? t(`list.openUnasked_${form(unasked)}`, { n: number(unasked) }) : ''
  }

  const whoOpen = whoHasThemOpen()
  const input =
    whoOpen === '' ? (open === undefined && several ? t('list.openKeptAny') : '') : `${whoOpen} ${t('list.openKept')}`
  const copyGoesLive =
    action === 'publish' && copies > 0 ? t('list.copyGoesLive', { button: t('workingCopy.apply') }) : ''
  const lines = [
    whereShown(),
    ...notes,
    copies > 0 && (action === 'publish' || action === 'trash')
      ? t(`list.copies.${action}_${form(copies)}`, { n: number(copies) })
      : '',
    copiesUnknown > 0 && action === 'trash'
      ? t(`list.copiesUnknown_${form(copiesUnknown)}`, { n: number(copiesUnknown) })
      : '',
    count === 0 ? copyGoesLive : '',
    input,
    inTab ? t('list.runsInTab') : '',
  ]
  const details = [
    input === '' ? '' : t(`list.openSaving.${action === 'trash' ? 'delete' : action}`),
    count > 0 ? copyGoesLive : '',
    several ? t('list.notPossible', { action: label }) : '',
  ]
  return { lines: lines.filter((line) => line !== ''), details: details.filter((line) => line !== '') }
}
