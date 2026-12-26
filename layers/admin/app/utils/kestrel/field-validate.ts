import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
import { TIME_OF_DAY_PATTERN } from '#kestrel-core/field-type-names'
import { boundaryCast } from '#kestrel/cast'
import { safeLinkUrl } from '#kestrel-core/app/utils/link-url'
import type { CatalogKey } from '../../i18n/define'
import { choiceValues, numberIsInteger } from './field-constraints.js'
import { isEmptyValue } from './empty-value'
import { dateRangeMode, dateRangeProblem } from './date-range-value'
import { entryLimits } from './entry-limits'
import { isKnownZone } from '../time-zones'

export type ValidationKey = Exclude<Extract<CatalogKey, `validation.${string}`>, `${string}_${'one' | 'other'}`> | 'validation.minItems' | 'validation.minEntries' | 'validation.maxEntries'

/** A rejected value as a catalog key and the values its text names; `useEditFormValidation` translates it. */
export interface ValidationProblem {
  key: ValidationKey
  params?: Record<string, number>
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

function tooManyItems(field: FieldDef, value: unknown, key: 'validation.overItems' | 'validation.overFiles' | 'validation.overChoices'): ValidationProblem | null {
  const { max } = entryLimits(field)
  return max !== undefined && Array.isArray(value) && value.length > max ? { key, params: { n: value.length, max } } : null
}

export function validateField(field: FieldDef, value: unknown, options: { entryField?: boolean } = {}): ValidationProblem | null {
  if (fieldIs(field, 'dateRange')) {
    const mode = dateRangeMode(field)
    const problem = dateRangeProblem(value, !!field.required, mode)
    return problem === null ? null : DATE_RANGE_PROBLEMS[problem]
  }
  if (isEmptyValue(value)) {
    if (fieldIs(field, 'choice')) {
      if (field.options.multiple && value === '') return INVALID_SELECTIONS
      if (!field.options.multiple && (Array.isArray(value) || (value === '' && !field.options.choices.some((one) => one.value === '')))) return INVALID_SELECTION
    }
    if (!field.required) return null
    return fieldIs(field, 'choice') && field.options.multiple ? { key: 'validation.selectAtLeastOne' } : REQUIRED
  }

  if (fieldIs(field, 'slug')) {
    return typeof value === 'string' && options.entryField && value.length > SLUG_MAX_LENGTH ? { key: 'validation.addressTooLong', params: { max: SLUG_MAX_LENGTH } } : null
  }

  if (fieldIs(field, 'text')) {
    if (typeof value !== 'string') return null
    const { minLength, maxLength } = field.options ?? {}
    if (minLength !== undefined && value.length < minLength) return { key: 'validation.minLength', params: { min: minLength } }
    if (maxLength !== undefined && value.length > maxLength) return { key: 'validation.maxLength', params: { max: maxLength } }
    return null
  }

  if (fieldIs(field, 'number')) {
    if (typeof value !== 'number' || Number.isNaN(value)) return { key: 'validation.number' }
    const opts = field.options
    const { min, max } = opts ?? {}
    if (numberIsInteger(opts) && !Number.isInteger(value)) return { key: 'validation.integer' }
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

  if (fieldIs(field, 'repeater')) {
    const { min } = entryLimits(field)
    if (min !== undefined && Array.isArray(value) && value.length < min) return { key: 'validation.minItems', params: { count: min } }
    return tooManyItems(field, value, 'validation.overItems')
  }

  if (fieldIs(field, 'media')) return tooManyItems(field, value, 'validation.overFiles')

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
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !allowed.has(v))) return INVALID_SELECTIONS
      return tooManyItems(field, value, 'validation.overChoices')
    }
    return typeof value === 'string' && allowed.has(value) ? null : INVALID_SELECTION
  }

  return null
}
