import type { Translate } from '../actions/types'
import { REQUIRED, type ValidationProblem } from './kestrel/field-validate'
import { validationText } from './validation-text'

const RULES: [RegExp, (m: RegExpMatchArray) => ValidationProblem][] = [
  [/^must have required property '[^']+'$/, () => REQUIRED],
  [/^must be (?:object|string|number|integer|boolean|array)$/, () => REQUIRED],
  [/^must NOT have fewer than (\d+) items$/, (m) => ({ key: 'validation.minItems', params: { count: Number(m[1]) } })],
  [/^must NOT have more than (\d+) items$/, (m) => ({ key: 'validation.maxItems', params: { count: Number(m[1]) } })],
  [/^must NOT have fewer than (\d+) characters$/, (m) => ({ key: 'validation.minLength', params: { min: Number(m[1]) } })],
  [/^must NOT have more than (\d+) characters$/, (m) => ({ key: 'validation.maxLength', params: { max: Number(m[1]) } })],
  [/^must be >= (-?[\d.]+)$/, (m) => ({ key: 'validation.min', params: { min: Number(m[1]) } })],
  [/^must be <= (-?[\d.]+)$/, (m) => ({ key: 'validation.max', params: { max: Number(m[1]) } })],
  [/^must match pattern/, () => ({ key: 'validation.invalidFormat' })],
  [/^must match format/, () => ({ key: 'validation.invalidFormat' })],
  [/^must be equal to one of the allowed values$/, () => ({ key: 'validation.allowedValue' })],
  [/^must be null$/, () => ({ key: 'validation.unexpected' })],
  [/^must pass "x-kestrel-ascending" keyword validation$|^must not be (?:less than|before) '?[^']+'?$/, () => ({ key: 'validation.dateRangeOrder' })],
]

/** The catalog key and values of a JSON-schema message the server sent, or null for a message no rule knows. */
export function schemaMessageProblem(message: string): ValidationProblem | null {
  for (const [pattern, render] of RULES) {
    const m = pattern.exec(message)
    if (m) return render(m)
  }
  return null
}

export function humanizeSchemaMessage(t: Translate, lang: string | undefined, message: string): string {
  const problem = schemaMessageProblem(message)
  return problem ? validationText(t, lang, problem) : message
}

export function humanizeSchemaProblem(t: Translate, lang: string | undefined, segments: string[], message: string): { segments: string[]; message: string } {
  const required = /^must have required property '([^']+)'$/.exec(message)
  if (required) return { segments: [...segments, required[1]!], message: validationText(t, lang, REQUIRED) }
  return { segments, message: humanizeSchemaMessage(t, lang, message) }
}
