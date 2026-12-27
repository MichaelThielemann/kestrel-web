import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'
import { itemBound } from '#kestrel-core/bound-keywords'

export interface EntryLimits {
  min?: number
  max?: number
}

/** The fewest and the most entries of a field that holds several: the rows of a repeater, and the values of a media, choice or relation field that takes more than one. Anything that is no positive whole number is ignored. */
export function entryLimits(field: FieldDef): EntryLimits {
  const several =
    fieldIs(field, 'repeater') ||
    ((fieldIs(field, 'media') || fieldIs(field, 'choice')) && field.options?.multiple) ||
    (fieldIs(field, 'relation') && field.relation.many)
  if (!several) return {}
  const { min, max } = field.options ?? {}
  return { min: itemBound(min), max: itemBound(max) }
}

export interface LimitState {
  /** The list holds exactly as many entries as it may. */
  full: boolean
  /** The list holds more entries than it may, as content stored before the limit existed does. */
  over: boolean
}

export function limitState(count: number, max: number | undefined): LimitState {
  return { full: max !== undefined && count === max, over: max !== undefined && count > max }
}
