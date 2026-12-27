import { fieldIs, type FieldDef, type FieldOf, type Localized } from '#kestrel-admin/types/kestrel'
import { brokenValueRules, type ValueKind } from '@michaelthielemann/kestrel-contracts/helpers/value-rules'
import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
import { isDecimals, textLength, withinDecimals } from '@michaelthielemann/kestrel-contracts/helpers/field-bounds'
import { lengthBound, valueBound, valueRules } from '#kestrel-core/bound-keywords'
import { TIME_OF_DAY_PATTERN } from '#kestrel-core/field-type-names'
import { boundaryCast } from '#kestrel/cast'
import { safeLinkUrl } from '#kestrel-core/app/utils/link-url'
import type { CatalogKey } from '../../i18n/define'
import { choiceValues, numberIsInteger } from './field-constraints.js'
import { isEmptyValue } from './empty-value'
import { dateRangeMode, dateRangeProblem } from './date-range-value'
import { entryLimits } from './entry-limits'
import { isKnownZone } from '../time-zones'
import { ruleMatcher } from '../rule-matcher'

const LIST_PROBLEMS = {
  repeater: { under: 'validation.underItems', over: 'validation.overItems' },
  media: { under: 'validation.underFiles', over: 'validation.overFiles' },
  choice: { under: 'validation.underChoices', over: 'validation.overChoices' },
  relation: { under: 'validation.underEntries', over: 'validation.overEntries' },
} as const

type UnderKey = (typeof LIST_PROBLEMS)[keyof typeof LIST_PROBLEMS]['under']

export type ValidationKey =
  | Exclude<Extract<CatalogKey, `validation.${string}`>, `${string}_${'one' | 'other'}`>
  | 'validation.decimals'
  | 'validation.minEntries'
  | 'validation.maxEntries'
  | UnderKey

/** A rejected value as a catalog key and the values its text names; `useEditFormValidation` translates it. */
export interface ValidationProblem {
  key: ValidationKey
  params?: Record<string, number>
  /** Whether the field may stay empty, the other way out of too few entries. */
  mayStayEmpty?: true
  /** What the pattern of a broken pattern rule allows, in the words of the website. */
  allows?: Localized
}

export const REQUIRED: ValidationProblem = { key: 'validation.required' }
const INVALID_DATE_TIME: ValidationProblem = { key: 'validation.invalidDateTime' }
const INVALID_SELECTION: ValidationProblem = { key: 'validation.invalidSelection' }
const INVALID_SELECTIONS: ValidationProblem = { key: 'validation.invalidSelections' }
const INVALID_TIME: ValidationProblem = { key: 'validation.invalidTime' }
const INVALID_TIME_ZONE: ValidationProblem = { key: 'validation.invalidTimeZone' }
const TIME_OF_DAY = new RegExp(TIME_OF_DAY_PATTERN)

const DATE_RANGE_PROBLEMS = {
  required: REQUIRED,
  bothEnds: { key: 'validation.dateRangeBothEnds' },
  order: { key: 'validation.dateRangeOrder' },
  invalid: INVALID_DATE_TIME,
} satisfies Record<NonNullable<ReturnType<typeof dateRangeProblem>>, ValidationProblem>

function listProblem(
  field: FieldDef,
  value: unknown,
  { under, over }: (typeof LIST_PROBLEMS)[keyof typeof LIST_PROBLEMS],
): ValidationProblem | null {
  if (!Array.isArray(value)) return null
  const { min, max } = entryLimits(field)
  const count = value.length
  if (min !== undefined && count < min)
    return { key: under, params: { count, min }, ...(field.required ? {} : { mayStayEmpty: true }) }
  return max !== undefined && count > max ? { key: over, params: { n: count, max } } : null
}

/** What is wrong with a text of more than `max` characters, or null. */
export function overLength(text: string, max: number | undefined): ValidationProblem | null {
  const n = textLength(text)
  return max !== undefined && n > max ? { key: 'validation.overLength', params: { n, max } } : null
}

function allowsOf(options: { rules?: readonly unknown[] } | undefined, pattern: string): Localized | undefined {
  const rule = boundaryCast<{ pattern: string; description?: Localized }[]>(options?.rules ?? [], 'host').find(
    (one) => one.pattern === pattern,
  )
  return rule?.description
}

function ruleProblem(
  field: FieldOf<'text'> | FieldOf<'richtext'>,
  value: string,
  kind: ValueKind,
): ValidationProblem | null {
  const [broken] = brokenValueRules(value, valueRules(field.options), kind, ruleMatcher.value)
  if (broken === undefined) return null
  const mayStayEmpty = field.required ? {} : { mayStayEmpty: true as const }
  if (typeof broken === 'string') return { key: `validation.rule.${broken}`, ...mayStayEmpty }
  const allows = allowsOf(field.options, broken.pattern)
  return allows === undefined
    ? { key: 'validation.rule.patternRefused', ...mayStayEmpty }
    : { key: 'validation.rule.pattern', allows, ...mayStayEmpty }
}

/** What is wrong with `value` in `field`, or null; of several causes the first of `fieldProblems`. */
export function validateField(
  field: FieldDef,
  value: unknown,
  options: { entryField?: boolean } = {},
): ValidationProblem | null {
  if (fieldIs(field, 'dateRange')) {
    const mode = dateRangeMode(field)
    const problem = dateRangeProblem(value, !!field.required, mode)
    return problem === null ? null : DATE_RANGE_PROBLEMS[problem]
  }
  if (isEmptyValue(value)) {
    if (fieldIs(field, 'choice')) {
      if (field.options.multiple && value === '') return INVALID_SELECTIONS
      if (
        !field.options.multiple &&
        (Array.isArray(value) || (value === '' && !field.options.choices.some((one) => one.value === '')))
      )
        return INVALID_SELECTION
    }
    if (!field.required) return null
    return fieldIs(field, 'choice') && field.options.multiple ? { key: 'validation.selectAtLeastOne' } : REQUIRED
  }

  if (fieldIs(field, 'slug')) {
    return typeof value === 'string' && options.entryField && value.length > SLUG_MAX_LENGTH
      ? { key: 'validation.addressTooLong', params: { max: SLUG_MAX_LENGTH } }
      : null
  }

  if (fieldIs(field, 'text')) {
    if (typeof value !== 'string') return null
    const min = lengthBound(field.options?.minLength)
    if (min !== undefined && textLength(value) < min) return { key: 'validation.minLength', params: { min } }
    return overLength(value, lengthBound(field.options?.maxLength)) ?? ruleProblem(field, value, 'text')
  }

  if (fieldIs(field, 'richtext')) return typeof value === 'string' ? ruleProblem(field, value, 'html') : null

  if (fieldIs(field, 'number')) {
    if (typeof value !== 'number' || Number.isNaN(value)) return { key: 'validation.number' }
    const opts = field.options
    const { decimals } = opts ?? {}
    const [min, max] = [valueBound(opts?.min), valueBound(opts?.max)]
    if (numberIsInteger(opts) && !Number.isInteger(value)) return { key: 'validation.integer' }
    if (isDecimals(decimals) && !withinDecimals(value, decimals))
      return { key: 'validation.decimals', params: { count: decimals } }
    if (min !== undefined && value < min) return { key: 'validation.min', params: { min } }
    if (max !== undefined && value > max) return { key: 'validation.max', params: { max } }
    return null
  }

  if (fieldIs(field, 'json')) return null

  if (fieldIs(field, 'link')) {
    const link = typeof value === 'object' ? boundaryCast<{ type?: unknown; url?: unknown }>(value, 'json') : {}
    if (link.type === 'external' && typeof link.url === 'string' && safeLinkUrl(link.url) === null) {
      return { key: 'validation.linkAddress' }
    }
    return null
  }

  if (fieldIs(field, 'repeater') || fieldIs(field, 'media') || fieldIs(field, 'relation'))
    return listProblem(field, value, LIST_PROBLEMS[field.type])

  if (fieldIs(field, 'datetime')) {
    return typeof value === 'number' && Number.isFinite(value) ? null : INVALID_DATE_TIME
  }

  if (fieldIs(field, 'time')) {
    return typeof value === 'string' && TIME_OF_DAY.test(value) ? null : INVALID_TIME
  }

  if (fieldIs(field, 'timeZone')) {
    return typeof value === 'string' && isKnownZone(value) ? null : INVALID_TIME_ZONE
  }

  if (fieldIs(field, 'choice')) {
    const opts = field.options
    const allowed = new Set(choiceValues(opts))
    if (opts.multiple) {
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !allowed.has(v)))
        return INVALID_SELECTIONS
      return listProblem(field, value, LIST_PROBLEMS.choice)
    }
    return typeof value === 'string' && allowed.has(value) ? null : INVALID_SELECTION
  }

  return null
}

/** Everything that is wrong with `value` in `field`: a list can hold what its field does not offer and have too few or too many entries at once. */
export function fieldProblems(
  field: FieldDef,
  value: unknown,
  options: { entryField?: boolean } = {},
): ValidationProblem[] {
  const problem = validateField(field, value, options)
  const count = problem?.key === 'validation.invalidSelections' ? listProblem(field, value, LIST_PROBLEMS.choice) : null
  return [problem, count].filter((one) => one !== null)
}
