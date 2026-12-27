import type { Translate } from '../actions/types'
import { fieldIs, type SerializedField } from '../types/kestrel'
import type { ValidationKey, ValidationProblem } from './kestrel/field-validate'
import { storedChoices } from './stored-choices'
import { validationText } from './validation-text'

const SERVER_KEYS: readonly ValidationKey[] = [
  'validation.invalidSelection',
  'validation.invalidFormat',
  'validation.refused',
]

/** What is wrong with a value a choice field does not offer; `multiple` as the field declares it. */
export const notOffered = (multiple: boolean): ValidationProblem => ({
  key: multiple ? 'validation.invalidSelections' : 'validation.invalidSelection',
})

/** The texts the answer of the server can have for a value a choice field does not offer. */
export const serverRefusals = (t: Translate, lang: string): string[] =>
  SERVER_KEYS.map((key) => validationText(t, lang, { key }))

/** `text`, a refusal of `value` in `field`, or what the field itself says where the server refused a value it does not offer. */
export function choiceRefusal(
  t: Translate,
  lang: string,
  field: SerializedField | undefined,
  value: unknown,
  text: string,
): string {
  if (field === undefined || !fieldIs(field, 'choice') || !serverRefusals(t, lang).includes(text)) return text
  const multiple = !!field.options.multiple
  const choices = field.options.choices.map((one) => ({ value: one.value, label: one.value }))
  return storedChoices(value, choices, multiple, String).some((one) => one.gone)
    ? validationText(t, lang, notOffered(multiple))
    : text
}
