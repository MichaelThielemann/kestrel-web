import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { safeLinkUrl } from '#kestrel-core/app/utils/link-url'
import type { CatalogKey } from '../../i18n/define'
import { choiceValues, numberIsInteger } from './field-constraints.js'

export type ValidationKey = Exclude<Extract<CatalogKey, `validation.${string}`>, `${string}_${'one' | 'other'}`> | 'validation.minItems' | 'validation.maxItems'

/** A rejected value as a catalog key and the values its text names; `useEditFormValidation` translates it. */
export interface ValidationProblem {
  key: ValidationKey
  params?: Record<string, number>
}

export const REQUIRED: ValidationProblem = { key: 'validation.required' }
const INVALID_DATE_TIME: ValidationProblem = { key: 'validation.invalidDateTime' }
const INVALID_SELECTION: ValidationProblem = { key: 'validation.invalidSelection' }

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

export function validateField(field: FieldDef, value: unknown): ValidationProblem | null {
  if (isEmpty(value)) return field.required ? REQUIRED : null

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

  if (fieldIs(field, 'datetime')) {
    const dt = field.options
    const p = dt?.precision ?? 'datetime'
    const re = p === 'date'
      ? /^\d{4}-\d{2}-\d{2}$/
      : p === 'time'
        ? /^\d{2}:\d{2}(:\d{2})?$/
        : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/
    if (typeof value === 'number') return Number.isFinite(value) ? null : INVALID_DATE_TIME
    return typeof value === 'string' && value && !re.test(value) ? INVALID_DATE_TIME : null
  }

  if (fieldIs(field, 'choice')) {
    const opts = field.options
    const allowed = new Set(choiceValues(opts))
    if (opts.multiple) {
      const arr = Array.isArray(value) ? boundaryCast<unknown[]>(value, 'json') : []
      if (field.required && arr.length === 0) return { key: 'validation.selectAtLeastOne' }
      if (arr.some((v) => typeof v !== 'string' || !allowed.has(v))) return INVALID_SELECTION
      return null
    }
    if (typeof value === 'string' && !allowed.has(value)) return INVALID_SELECTION
    return null
  }

  return null
}
