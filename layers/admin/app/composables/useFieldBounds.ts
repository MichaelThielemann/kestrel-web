import { computed } from 'vue'
import { fieldProblems, type ValidationProblem } from '#kestrel-admin/utils/kestrel/field-validate'
import type { DocumentForm } from '../utils/document-references'
import { asFieldDef } from '../utils/edit-form'
import { formSpots, type FormSpot } from '../utils/form-spots'

const OVER_LIMIT_KEYS: ReadonlySet<string> = new Set([
  'validation.overItems',
  'validation.overFiles',
  'validation.overChoices',
  'validation.overEntries',
  'validation.overLength',
])
const BELOW_KEYS: ReadonlySet<string> = new Set([
  'validation.minLength',
  'validation.min',
  'validation.underItems',
  'validation.underFiles',
  'validation.underChoices',
  'validation.underEntries',
  'validation.rule.noEmptyContent',
  'validation.rule.email',
  'validation.rule.url',
  'validation.rule.pattern',
  'validation.rule.patternRefused',
])
const OTHER_BOUND_KEYS: ReadonlySet<string> = new Set([
  'validation.addressTooLong',
  'validation.max',
  'validation.integer',
  'validation.decimals',
])

/** Whether the value is a list or a text above its maximum, which the field itself shows with its counter. */
export const isOverLimit = ({ key }: ValidationProblem): boolean => OVER_LIMIT_KEYS.has(key)

/** Whether the value is below a minimum or breaks a rule on its input, which it also does while an editor is still entering it. */
export const isBelow = ({ key }: ValidationProblem): boolean => BELOW_KEYS.has(key)

/** Whether the value is outside a bound of its field, which the server refuses only in a write that carries it. */
export const isOutOfBounds = (problem: ValidationProblem): boolean =>
  isOverLimit(problem) || isBelow(problem) || OTHER_BOUND_KEYS.has(problem.key)

export interface BrokenSpot extends FormSpot {
  problem: ValidationProblem
}

/** Everything that is wrong with the value at `spot`. */
export const spotProblems = ({ field, value, way, blockId }: FormSpot): ValidationProblem[] =>
  fieldProblems(asFieldDef(field), value, { entryField: blockId === undefined && way.length === 1 })

function brokenSpots(form: DocumentForm): BrokenSpot[] {
  return [...formSpots(form)].flatMap((spot) =>
    spotProblems(spot)
      .filter(isOutOfBounds)
      .map((problem) => ({ ...spot, problem })),
  )
}

const sameSpot = ({ blockId = '', way, value }: FormSpot) =>
  JSON.stringify([blockId, way.filter((_, at) => at % 2 === 0), value])

/**
 * The values of a form outside the bounds of their fields. `saved` gives the stored document, whose values an editor did
 * not enter just now; a value counts as stored wherever its row or block moved.
 */
export function useFieldBounds(form: () => DocumentForm, saved: () => Record<string, unknown>) {
  const broken = computed(() => brokenSpots(form()))
  const stored = computed(() => new Set(brokenSpots({ ...form(), values: saved() }).map(sameSpot)))
  return { broken, isStored: (spot: FormSpot) => stored.value.has(sameSpot(spot)) }
}
