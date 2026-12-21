import { fieldIs, type FieldDef } from '#kestrel-admin/types/kestrel'

export interface EntryLimits {
  min?: number
  max?: number
}

const wholeNumber = (value: unknown): number | undefined => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined)

/** The row limits of a repeater, the file limit of a media field with `multiple` and the value limit of a choice with `multiple`; anything that is no positive whole number is ignored. */
export function entryLimits(field: FieldDef): EntryLimits {
  if (fieldIs(field, 'repeater')) {
    const { min, max } = field.options
    return { min: wholeNumber(min), max: wholeNumber(max) }
  }
  if (fieldIs(field, 'media') && field.options?.multiple) return { max: wholeNumber(field.options.max) }
  if (fieldIs(field, 'choice') && field.options.multiple) return { max: wholeNumber(field.options.max) }
  return {}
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
