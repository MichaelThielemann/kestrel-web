import type { Translate } from '../actions/types'
import type { DisplayText } from './display-text'
import type { ValidationKey, ValidationProblem } from './kestrel/field-validate'
import { writeNumberText } from './number-text'
import { resolveLocalized } from './localized'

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

const INPUT_BOUNDS: ReadonlySet<ValidationKey> = new Set<ValidationKey>([
  'validation.min',
  'validation.max',
  'validation.greaterThan',
  'validation.lessThan',
])

const PLURAL_KEYS: Partial<Record<ValidationKey, { one: string; other: string }>> = {
  'validation.decimals': { one: 'validation.decimals_one', other: 'validation.decimals_other' },
  'validation.underItems': { one: 'validation.underItems_one', other: 'validation.underItems_other' },
  'validation.underFiles': { one: 'validation.underFiles_one', other: 'validation.underFiles_other' },
  'validation.underChoices': { one: 'validation.underChoices_one', other: 'validation.underChoices_other' },
  'validation.underEntries': { one: 'validation.underEntries_one', other: 'validation.underEntries_other' },
  'validation.minEntries': { one: 'validation.minEntries_one', other: 'validation.minEntries_other' },
  'validation.maxEntries': { one: 'validation.maxEntries_one', other: 'validation.maxEntries_other' },
}

const FIX_KEYS: Partial<Record<ValidationKey, ValidationKey>> = {
  'validation.invalidSelection': 'validation.invalidSelection.fix',
  'validation.invalidSelections': 'validation.invalidSelections.fix',
  'validation.linkAddress': 'validation.linkAddress.fix',
  'validation.invalidJson': 'validation.invalidJson.fix',
  'validation.kept': 'validation.kept.fix',
  'validation.underItems': 'validation.underItems.fix',
  'validation.underFiles': 'validation.underFiles.fix',
  'validation.underChoices': 'validation.underChoices.fix',
  'validation.underEntries': 'validation.underEntries.fix',
  'validation.overItems': 'validation.overItems.fix',
  'validation.overFiles': 'validation.overFiles.fix',
  'validation.overChoices': 'validation.overChoices.fix',
  'validation.overEntries': 'validation.overEntries.fix',
  'validation.overLength': 'validation.overLength.fix',
  'validation.rule.noEmptyContent': 'validation.rule.noEmptyContent.fix',
  'validation.rule.email': 'validation.rule.email.fix',
  'validation.rule.url': 'validation.rule.url.fix',
  'validation.rule.pattern': 'validation.rule.pattern.fix',
  'validation.rule.patternRefused': 'validation.rule.patternRefused.fix',
}

const FIX_OR_EMPTY_KEYS: Partial<Record<ValidationKey, ValidationKey>> = {
  'validation.underItems': 'validation.underItems.fixOrEmpty',
  'validation.underFiles': 'validation.underFiles.fixOrEmpty',
  'validation.underChoices': 'validation.underChoices.fixOrEmpty',
  'validation.underEntries': 'validation.underEntries.fixOrEmpty',
  'validation.rule.noEmptyContent': 'validation.rule.noEmptyContent.fixOrEmpty',
  'validation.rule.email': 'validation.rule.email.fixOrEmpty',
  'validation.rule.url': 'validation.rule.url.fixOrEmpty',
  'validation.rule.pattern': 'validation.rule.pattern.fixOrEmpty',
  'validation.rule.patternRefused': 'validation.rule.patternRefused.fixOrEmpty',
}

const fixKey = ({ key, mayStayEmpty }: ValidationProblem): ValidationKey | undefined =>
  (mayStayEmpty ? FIX_OR_EMPTY_KEYS[key] : undefined) ?? FIX_KEYS[key]

/** Every catalog key `validationText` can look up for `problem`: the key itself, or both plural forms of it, and that of its fix. */
export function validationKeys(problem: ValidationProblem): string[] {
  const plural = PLURAL_KEYS[problem.key]
  const fix = fixKey(problem)
  return [...(plural ? [plural.one, plural.other] : [problem.key]), ...(fix === undefined ? [] : [fix])]
}

const sentence = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`)

const fixMark = (t: Translate) => `\n${t('fix.label')}: `

/** The text of a mark at a field that names `cause` and, on a line of its own, what to do about it. */
export const causeAndFix = (t: Translate, cause: string, fix: string): string => `${cause}${fixMark(t)}${fix}`

/**
 * The text of a problem in the admin language: its numbers in that language's format, a count in the right plural, and on
 * a line of its own what to do about it where the catalog says so.
 */
export function validationText(t: Translate, lang: string | undefined, problem: ValidationProblem): string {
  const params =
    problem.params &&
    Object.fromEntries(
      Object.entries(problem.params).map(([name, value]) => [
        name,
        INPUT_BOUNDS.has(problem.key) ? writeNumberText(value, lang ?? 'en') : numberText(value, lang),
      ]),
    )
  const plural = PLURAL_KEYS[problem.key]
  const count = problem.params?.count
  const key = plural ? plural[pluralRule(lang, count ?? 0)] : problem.key
  const cause = t(
    key,
    problem.allows === undefined
      ? params
      : { ...params, allows: sentence(resolveLocalized(problem.allows, lang ?? 'en') ?? '') },
  )
  const fix = fixKey(problem)
  return fix === undefined ? cause : causeAndFix(t, cause, t(fix))
}

/** The text of a field that holds no JSON. */
export const invalidJsonText = (t: Translate): string => validationText(t, undefined, { key: 'validation.invalidJson' })

/** The text of a mark as its cause and, where it names one, what to do about it. */
export function validationParts(t: Translate, text: string): { cause: string; fix?: string } {
  const [cause = '', ...fixes] = text.split(fixMark(t))
  return { cause, ...(fixes.length ? { fix: fixes.join(' ') } : {}) }
}

/** The text of a mark as a field shows it: what to do about it apart from its cause. */
export function fieldText(t: Translate, text: DisplayText | null | undefined): DisplayText | null | undefined {
  if (typeof text !== 'string') return text
  const { cause, fix } = validationParts(t, text)
  return fix === undefined ? text : { message: cause, fix }
}
