import { REPLACED_ANSWER, type ReplacedChoice } from '#kestrel-core/trash-restore'
import type { Document } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { placeName } from './gap-places'
import { choicesOf, statusLabel } from './workflow-status'
import { stateLabel } from './workflow-transitions'

const isReplaced = (value: unknown): value is ReplacedChoice =>
  typeof value === 'object' &&
  value !== null &&
  'path' in value &&
  typeof value.path === 'string' &&
  'value' in value &&
  typeof value.value === 'string' &&
  'written' in value &&
  typeof value.written === 'string'

/** The choices of a restored entry that came back as another one, as the answer lists them. */
export function replacedChoices(answer: Document): ReplacedChoice[] {
  const found = answer[REPLACED_ANSWER]
  return Array.isArray(found) ? found.filter(isReplaced) : []
}

type Owner = Pick<AdminCollection, 'fields' | 'workflow' | 'workflowLabels'>

function said(
  t: Translate,
  lang: string,
  choices: readonly ReplacedChoice[],
  collection: Owner,
  shown?: string,
): string[] {
  const { fields = {}, workflow } = collection
  const each = choices.map(({ locale, path, value, written }) => {
    const name = path.slice(1)
    const word = (choice: string) => {
      const state = name === workflow?.field ? stateLabel(collection, choice, t, lang) : choice
      return state === choice ? statusLabel(choicesOf(fields[name]), choice, lang) : state
    }
    const label = placeName(path, null, { fields, blocks: [] }, lang, t)
    return t('trash.replaced.choice', {
      field: locale === undefined || locale === shown ? label : `${label} (${locale.toUpperCase()})`,
      value: word(value),
      written: word(written),
    })
  })
  return [...new Set(each)]
}

/** Says of each choice what it was and what it is now, in the words of `collection`; one in another language than `shown` names it. */
export const replacedText = (
  t: Translate,
  lang: string,
  choices: readonly ReplacedChoice[],
  collection: Owner,
  shown: string | undefined,
): string => said(t, lang, choices, collection, shown).join(', ')

/** The same for the choices of several entries, each change once whatever language it is in. */
export const replacedLines = (
  t: Translate,
  lang: string,
  choices: readonly ReplacedChoice[],
  collection: Owner,
): string[] =>
  said(
    t,
    lang,
    choices.map(({ locale: _, ...choice }) => choice),
    collection,
  ).map((line) => `${line}.`)
