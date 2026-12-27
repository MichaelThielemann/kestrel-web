import { decimalsOfSentence } from '@michaelthielemann/kestrel-contracts/helpers/field-bounds'
import { valueRuleOfSentence } from '@michaelthielemann/kestrel-contracts/helpers/value-rules'
import { SAFE_LINK_URL_PATTERN } from '#kestrel-core/app/utils/link-url'
import type { Translate } from '../actions/types'
import { REQUIRED, type ValidationProblem } from './kestrel/field-validate'
import { validationText } from './validation-text'

const minLength = (min: number): ValidationProblem =>
  min === 1 ? REQUIRED : { key: 'validation.minLength', params: { min } }

const LINK_ADDRESS = `must match pattern "${SAFE_LINK_URL_PATTERN}"`

const RULES: [RegExp, (m: RegExpMatchArray) => ValidationProblem][] = [
  [/^must have required property '[^']+'$/, () => REQUIRED],
  [/^must be integer(?:,null)?$/, () => ({ key: 'validation.integer' })],
  [/^must be (?:object|string|number|boolean|array)$/, () => REQUIRED],
  [
    /^must be (?:object|string|number|integer|boolean|array)(?:,(?:object|string|number|integer|boolean|array))*,null$/,
    () => ({ key: 'validation.invalidFormat' }),
  ],
  [
    /^must NOT have fewer than (\d+) items$/,
    (m) => ({ key: 'validation.minEntries', params: { count: Number(m[1]) } }),
  ],
  [/^must NOT have more than (\d+) items$/, (m) => ({ key: 'validation.maxEntries', params: { count: Number(m[1]) } })],
  [/^must NOT have fewer than (\d+) characters$/, (m) => minLength(Number(m[1]))],
  [
    /^must NOT have more than (\d+) characters$/,
    (m) => ({ key: 'validation.maxLength', params: { max: Number(m[1]) } }),
  ],
  [/^must be >= (-?[\d.]+)$/, (m) => ({ key: 'validation.min', params: { min: Number(m[1]) } })],
  [/^must be <= (-?[\d.]+)$/, (m) => ({ key: 'validation.max', params: { max: Number(m[1]) } })],
  [/^must match pattern/, () => ({ key: 'validation.invalidFormat' })],
  [/^matches none of the \d+ anyOf schemas$/, () => ({ key: 'validation.invalidFormat' })],
  [/^must match format/, () => ({ key: 'validation.invalidFormat' })],
  [/^must be equal to one of the allowed values$/, () => ({ key: 'validation.invalidSelection' })],
  [/^required$/, () => REQUIRED],
  [/^must be null$/, () => ({ key: 'validation.unexpected' })],
  [/^must be unique\b/, () => ({ key: 'validation.unique' })],
  [/^is required$/, () => REQUIRED],
  [/^must not be changed by this account$/, () => ({ key: 'validation.kept' })],
  [
    /^expected (?:string|number|integer|boolean|array|object|null)(?: or (?:string|number|integer|boolean|array|object|null))*, got (?:null|undefined)$/,
    () => REQUIRED,
  ],
  [
    /^expected (?:string|number|integer|boolean|array|object|null)(?: or (?:string|number|integer|boolean|array|object|null))*, got (?:string|number|boolean|array|object)$/,
    () => ({ key: 'validation.invalidFormat' }),
  ],
  [/^expected (?:one of )?(?:"|-?\d|true$|false$|null$|\{|\[)/, () => ({ key: 'validation.allowedValue' })],
  [/^does not match /, () => ({ key: 'validation.invalidFormat' })],
  [/^shorter than minLength (\d+)$/, (m) => minLength(Number(m[1]))],
  [/^longer than maxLength (\d+)$/, (m) => ({ key: 'validation.maxLength', params: { max: Number(m[1]) } })],
  [/^below minimum (-?[\d.]+)$/, (m) => ({ key: 'validation.min', params: { min: Number(m[1]) } })],
  [/^above maximum (-?[\d.]+)$/, (m) => ({ key: 'validation.max', params: { max: Number(m[1]) } })],
  [
    /^not above exclusiveMinimum (-?[\d.]+)$/,
    (m) => ({ key: 'validation.greaterThan', params: { min: Number(m[1]) } }),
  ],
  [/^not below exclusiveMaximum (-?[\d.]+)$/, (m) => ({ key: 'validation.lessThan', params: { max: Number(m[1]) } })],
  [/^fewer than minItems (\d+)$/, (m) => ({ key: 'validation.minEntries', params: { count: Number(m[1]) } })],
  [/^more than maxItems (\d+)$/, (m) => ({ key: 'validation.maxEntries', params: { count: Number(m[1]) } })],
  [/^more than maxProperties (\d+)$/, (m) => ({ key: 'validation.maxProperties', params: { max: Number(m[1]) } })],
  [/^matches \d+ of \d+ oneOf schemas, expected exactly 1$/, () => ({ key: 'validation.invalidFormat' })],
  [
    /^(?:is not allowed by additionalProperties: false|is a body member and must not be sent in the query)$/,
    () => ({ key: 'validation.unexpected' }),
  ],
]

/** The catalog key and values of a JSON-schema message the server sent, or null for a message no rule knows. */
export function schemaMessageProblem(message: string): ValidationProblem | null {
  if (message === LINK_ADDRESS) return { key: 'validation.linkAddress' }
  const rule = valueRuleOfSentence(message)
  if (rule !== undefined)
    return { key: typeof rule === 'string' ? `validation.rule.${rule}` : 'validation.rule.patternRefused' }
  const decimals = decimalsOfSentence(message)
  if (decimals !== undefined)
    return decimals === 0 ? { key: 'validation.integer' } : { key: 'validation.decimals', params: { count: decimals } }
  for (const [pattern, render] of RULES) {
    const m = pattern.exec(message)
    if (m) return render(m)
  }
  return null
}

/** `message` of the server's schema check in the admin language; one general sentence for a message no rule knows. */
export function humanizeSchemaMessage(t: Translate, lang: string | undefined, message: string): string {
  const problem = schemaMessageProblem(message)
  return problem ? validationText(t, lang, problem) : t('validation.refused')
}

export function humanizeSchemaProblem(
  t: Translate,
  lang: string | undefined,
  segments: string[],
  message: string,
): { segments: string[]; message: string } {
  const required = /^must have required property '([^']+)'$/.exec(message)
  if (required) return { segments: [...segments, required[1]!], message: validationText(t, lang, REQUIRED) }
  return { segments, message: humanizeSchemaMessage(t, lang, message) }
}
