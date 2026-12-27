import { afterEach, describe, expect, it } from 'vitest'
import { matchesPattern } from '#kestrel-core/condition-engine'
import { validationText } from './validation-text'
import { validateField } from './kestrel/field-validate'
import { ruleMatcher } from './rule-matcher'
import { schemaMessageProblem } from './schema-messages'
import { patternDescriptions } from './pattern-descriptions'
import { isOutOfBounds, isBelow } from '../composables/useFieldBounds'
import { en } from '../i18n/en'
import { asFieldDef } from './edit-form'
import { patternRuleSentence, valueRuleSentence } from '@michaelthielemann/kestrel-contracts/helpers/value-rules'

const code = { pattern: '^[A-Z]{2}$', description: { en: 'two capital letters', de: 'zwei Großbuchstaben' } }
const text = (options: Record<string, unknown>, required = false) =>
  asFieldDef({ type: 'text', required, unique: false, options })
const t = (key: string, params?: Record<string, unknown>) => {
  let out = (en as Record<string, string>)[key] ?? key
  for (const [name, value] of Object.entries(params ?? {})) out = out.replace(`{${name}}`, String(value))
  return out
}

afterEach(() => {
  ruleMatcher.value = undefined
})

describe('the rules of a field in the admin', () => {
  it('names the first broken rule in the order of the field, with the way out of an empty field where it may stay empty', () => {
    const field = text({ rules: ['noEmptyContent', 'email'] })

    expect(validateField(field, '  ')).toEqual({ key: 'validation.rule.noEmptyContent', mayStayEmpty: true })
    expect(validateField(field, 'a')).toEqual({ key: 'validation.rule.email', mayStayEmpty: true })
    expect(validateField(field, 'a@example.org')).toBeNull()
    expect(validateField(field, '')).toBeNull()
    expect(validateField(text({ rules: ['url'] }, true), 'a')).toEqual({ key: 'validation.rule.url' })
  })

  it('names a bound before a rule, and judges rich text by what it holds', () => {
    expect(validateField(text({ maxLength: 2, rules: ['email'] }), 'abc')?.key).toBe('validation.overLength')
    const body = asFieldDef({
      type: 'richtext',
      required: false,
      unique: false,
      options: { rules: ['noEmptyContent'] },
    })

    expect(validateField(body, '<p>&nbsp;</p>')?.key).toBe('validation.rule.noEmptyContent')
    expect(validateField(body, '<p><img src="/a.png"></p>')).toBeNull()
  })

  it('leaves a pattern rule unjudged until the engine is there, and then says what it allows', () => {
    const field = text({ maxLength: 4, rules: [code] })
    expect(validateField(field, 'ab')).toBeNull()

    ruleMatcher.value = matchesPattern
    const problem = validateField(field, 'ab')

    expect(problem).toEqual({ key: 'validation.rule.pattern', allows: code.description, mayStayEmpty: true })
    expect(validationText(t, 'en', problem!)).toBe(
      'This text does not have the allowed form. Allowed: two capital letters.\nFix: Change the text to the allowed form, or clear the field.',
    )
    expect(patternDescriptions(field)).toEqual([code.description])
  })

  it('counts as a value out of bounds that is not named while it is being entered', () => {
    for (const key of [
      'validation.rule.noEmptyContent',
      'validation.rule.email',
      'validation.rule.url',
      'validation.rule.pattern',
      'validation.rule.patternRefused',
    ] as const) {
      expect([isOutOfBounds({ key }), isBelow({ key })]).toEqual([true, true])
    }
  })

  it('reads the sentences the server refuses a rule with', () => {
    for (const rule of ['noEmptyContent', 'email', 'url'] as const)
      expect(schemaMessageProblem(valueRuleSentence(rule))).toEqual({ key: `validation.rule.${rule}` })
    expect(schemaMessageProblem(patternRuleSentence(2))).toEqual({ key: 'validation.rule.patternRefused' })
  })
})
