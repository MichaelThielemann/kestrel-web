import type { Translate } from '../actions/types'
import type { ValidationKey, ValidationProblem } from './kestrel/field-validate'
import { writeNumberText } from './number-text'

/** The plural form the catalogs of the shipped languages distinguish: one, or every other count. */
export function pluralRule(lang: string | undefined, count: number): 'one' | 'other' {
  try {
    return new Intl.PluralRules(lang).select(count) === 'one' ? 'one' : 'other'
  } catch {
    return count === 1 ? 'one' : 'other'
  }
}

function numberText(value: number, lang: string | undefined): string {
  try {
    return new Intl.NumberFormat(lang).format(value)
  } catch {
    return String(value)
  }
}

const INPUT_BOUNDS: ReadonlySet<ValidationKey> = new Set<ValidationKey>(['validation.min', 'validation.max', 'validation.greaterThan', 'validation.lessThan'])

const PLURAL_KEYS: Partial<Record<ValidationKey, { one: string, other: string }>> = {
  'validation.minItems': { one: 'validation.minItems_one', other: 'validation.minItems_other' },
  'validation.minEntries': { one: 'validation.minEntries_one', other: 'validation.minEntries_other' },
  'validation.maxEntries': { one: 'validation.maxEntries_one', other: 'validation.maxEntries_other' },
}

const FIX_KEYS: Partial<Record<ValidationKey, ValidationKey>> = { 'validation.linkAddress': 'validation.linkAddress.fix' }

/** Every catalog key `validationText` can look up for `problem`: the key itself, or both plural forms of it, and that of its fix. */
export function validationKeys(problem: ValidationProblem): string[] {
  const plural = PLURAL_KEYS[problem.key]
  const fix = FIX_KEYS[problem.key]
  return [...(plural ? [plural.one, plural.other] : [problem.key]), ...(fix === undefined ? [] : [fix])]
}

const fixLine = (t: Translate, key: ValidationKey) => `\n${t('fix.label')}: ${t(key)}`

/** A text of `validationText`, or several joined, as the causes and, where one names it, what to do about it. */
export function validationParts(t: Translate, text: string): { cause: string, fix?: string } {
  const named = Object.values(FIX_KEYS).filter((key) => text.includes(fixLine(t, key)))
  const cause = named.reduce((rest, key) => rest.replaceAll(fixLine(t, key), ''), text)
  return named.length === 0 ? { cause } : { cause, fix: named.map((key) => t(key)).join(' ') }
}

/** The text of a problem in the admin language: its numbers in that language's format, a count in the right plural, and on a line of its own what to do about it where the catalog says so. */
export function validationText(t: Translate, lang: string | undefined, problem: ValidationProblem): string {
  const params = problem.params && Object.fromEntries(Object.entries(problem.params).map(([name, value]) => [name, INPUT_BOUNDS.has(problem.key) ? writeNumberText(value, lang ?? 'en') : numberText(value, lang)]))
  const plural = PLURAL_KEYS[problem.key]
  const count = problem.params?.count
  const key = plural ? plural[pluralRule(lang, count ?? 0)] : problem.key
  const fix = FIX_KEYS[problem.key]
  return fix === undefined ? t(key, params) : `${t(key, params)}${fixLine(t, fix)}`
}
