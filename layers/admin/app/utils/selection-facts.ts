import type { Translate } from '../actions/types'
import { formatCount } from './count-format'
import { pluralRule } from './validation-text'

/** What a list shows of chosen entries: how many are not among its rows, and what its marks say about who has them open. */
export interface ShownFacts {
  elsewhere: number
  /** How many shown entries others have open, and for how many entries that was not asked; absent in a list without marks. */
  open?: { seen: number, unasked: number } | undefined
}

/** What a dialog says about the entries an action is about to change, counted when it opens. */
export interface SelectionFacts extends ShownFacts {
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
  facts: SelectionFacts
  /** How many of the chosen entries the action changes. */
  count: number
  /** Only one entry was chosen. */
  single: boolean
  /** What else there is to say about the chosen entries, such as which of them stay as they are. */
  notes: readonly string[]
}

/** The sentences about chosen entries, one paragraph for each subject. */
export function factLines(t: Translate, lang: string, { action, facts, count, single, notes }: FactsAsked): string[] {
  const form = (n: number) => (single ? 'single' : pluralRule(lang, n))
  const number = (n: number) => ({ n: formatCount(n, lang) })
  const { elsewhere, open = { seen: 0, unasked: 0 }, copies = 0, copiesUnknown = 0, inTab } = facts
  const several = count > 0 && !single
  const openPossible = open.seen > 0 || (several && (facts.open === undefined || open.unasked > 0))
  const paragraphs = [
    [several && elsewhere > 0 && t(`list.elsewhere_${form(elsewhere)}`, number(elsewhere))],
    ...notes.map((note) => [note]),
    [
      copies > 0 && t(`list.copies_${form(copies)}`, number(copies)),
      copies > 0 && t(`list.copies.${action}`),
      copiesUnknown > 0 && t(`list.copiesUnknown_${form(copiesUnknown)}`, number(copiesUnknown)),
      copiesUnknown > 0 && action === 'delete' && t('list.copiesUnknown.delete'),
    ],
    [
      open.seen > 0 && t(`list.openElsewhere_${form(open.seen)}`, number(open.seen)),
      several && open.unasked > 0 && t(`list.openUnasked_${form(open.unasked)}`, number(open.unasked)),
      openPossible && t(`list.openInput.${action === 'trash' ? 'delete' : action}`),
    ],
    [several && t('list.notPossible')],
    [inTab && t('list.runsInTab')],
  ]
  return paragraphs.map((said) => said.filter((sentence) => sentence !== false).join(' ')).filter((line) => line !== '')
}
