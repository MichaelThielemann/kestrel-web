import { isDecimals, MAX_DECIMALS } from '@michaelthielemann/kestrel-contracts/helpers/field-bounds'
import {
  VALUE_RULES,
  type ValueRule,
  type ValueRuleName,
} from '@michaelthielemann/kestrel-contracts/helpers/value-rules'

type Schema = Record<string, unknown>

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A bound a field declares as a count: a positive whole number, anything else is no bound. */
export function itemBound(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

/** A bound a field declares as a length: a non-negative whole number, anything else is no bound. */
export function lengthBound(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined
}

/** A bound a field declares as a value of a number: any finite number, anything else is no bound. */
export function valueBound(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** Whether the options of a number field allow whole numbers only: `decimals: 0`, or no `decimals` and no `integer: false`. */
export function takesWholeNumbers(options: unknown): boolean {
  const { integer, decimals } = isObject(options) ? options : {}
  return isDecimals(decimals) ? decimals === 0 : integer !== false
}

function atLeast(keyword: 'minLength' | 'minItems', least: number | undefined): Schema {
  return least === undefined || least < 2 ? {} : { if: { [keyword]: 1 }, then: { [keyword]: least } }
}

const isRuleName = (rule: unknown): rule is ValueRuleName => VALUE_RULES.some((name) => name === rule)

/** The rules the options of a field declare, in their order; an entry that is no rule is left out. */
export function valueRules(options: unknown): ValueRule[] {
  const declared: unknown = isObject(options) ? options.rules : undefined
  if (!Array.isArray(declared)) return []
  return declared.flatMap((rule: unknown): ValueRule[] => {
    if (isRuleName(rule)) return [rule]
    return isObject(rule) && typeof rule.pattern === 'string' ? [{ pattern: rule.pattern }] : []
  })
}

/** The JSON Schema keyword the rules of a field state, without their descriptions, which the schema has no place for. */
export function rulesKeyword(options: unknown): Schema {
  const rules = valueRules(options)
  return rules.length === 0 ? {} : { 'x-kestrel-rules': rules }
}

/** The JSON Schema keywords the options of a text field state: its longest length, its shortest for a text that is not empty, and its rules. */
export function textBounds(options: unknown): Schema {
  const { minLength, maxLength } = isObject(options) ? options : {}
  const most = lengthBound(maxLength)
  return {
    ...(most === undefined ? {} : { maxLength: most }),
    ...atLeast('minLength', lengthBound(minLength)),
    ...rulesKeyword(options),
  }
}

/** The JSON Schema type and keywords the options of a number field state: whole numbers or its decimal places, its smallest and its largest value. */
export function numberBounds(options: unknown): Schema & { type: 'integer' | 'number' } {
  const { min, max, decimals } = isObject(options) ? options : {}
  const least = valueBound(min)
  const most = valueBound(max)
  const whole = takesWholeNumbers(options)
  return {
    type: whole ? 'integer' : 'number',
    ...(whole || !isDecimals(decimals) ? {} : { 'x-kestrel-decimals': decimals }),
    ...(least === undefined ? {} : { minimum: least }),
    ...(most === undefined ? {} : { maximum: most }),
  }
}

/** The JSON Schema keywords the options of a list field state: the most entries, and the fewest for a list that is not empty. */
export function itemsBounds(options: unknown): Schema {
  const { min, max } = isObject(options) ? options : {}
  const most = itemBound(max)
  return { ...(most === undefined ? {} : { maxItems: most }), ...atLeast('minItems', itemBound(min)) }
}

/** Why the bounds a field declares cannot hold, and what corrects them. */
export interface BoundConflict {
  cause: string
  hint: string
}

function inverted(
  low: string,
  least: number | undefined,
  high: string,
  most: number | undefined,
): BoundConflict | undefined {
  if (least === undefined || most === undefined || least <= most) return undefined
  return {
    cause: `\`${low}\` ${least} is above \`${high}\` ${most}, so no value fits both`,
    hint: `lower \`${low}\` or raise \`${high}\``,
  }
}

function numberConflict({ min, max, integer, decimals }: Record<string, unknown>): BoundConflict | undefined {
  if (decimals !== undefined && !isDecimals(decimals)) {
    return {
      cause: `\`decimals\` ${JSON.stringify(decimals)} is no whole number from 0 to ${MAX_DECIMALS}`,
      hint: 'set `decimals` to the number of decimal places the field takes',
    }
  }
  if (integer === true && isDecimals(decimals) && decimals > 0) {
    return {
      cause: `\`integer: true\` takes no decimal places, and \`decimals\` allows ${decimals}`,
      hint: 'drop `integer` or `decimals`',
    }
  }
  return inverted('min', valueBound(min), 'max', valueBound(max))
}

/** The conflict in the bounds the `options` of a field of `type` declare, or `undefined`: a lower bound above the upper one, whole numbers with decimal places, or decimal places no number can have. */
export function boundConflict(type: string, options: unknown): BoundConflict | undefined {
  if (!isObject(options)) return undefined
  if (type === 'number') return numberConflict(options)
  if (type === 'text')
    return inverted('minLength', lengthBound(options.minLength), 'maxLength', lengthBound(options.maxLength))
  if (type === 'repeater' || type === 'media' || type === 'choice' || type === 'relation')
    return inverted('min', itemBound(options.min), 'max', itemBound(options.max))
  return undefined
}

/** Every {@link boundConflict} of a field and of the fields its rows hold, at any depth, each with the path from the field (`rows.label`, empty for the field itself). */
export function boundConflicts(type: string, options: unknown, path = ''): (BoundConflict & { path: string })[] {
  const own = boundConflict(type, options)
  const rows =
    type === 'repeater' && isObject(options) && isObject(options.fields) ? Object.entries(options.fields) : []
  const nested = rows.flatMap(([name, field]) =>
    isObject(field) && typeof field.type === 'string'
      ? boundConflicts(field.type, field.options, path === '' ? name : `${path}.${name}`)
      : [],
  )
  return [...(own === undefined ? [] : [{ ...own, path }]), ...nested]
}

const CLOSING_KEYWORDS = ['unevaluatedItems', 'unevaluatedProperties']
const OWN_ID = 'urn:kestrel-web:own'

/**
 * `own` with `bounds` as a further condition of its values. A schema with `unevaluatedItems` or `unevaluatedProperties`
 * at its root stands whole in an `allOf` member, so that what `bounds` evaluate does not count for it; the member has an
 * `$id`, against which the references of `own` still resolve.
 */
export function withBoundsOn(own: Schema, bounds: unknown): Schema {
  if (CLOSING_KEYWORDS.some((keyword) => Object.hasOwn(own, keyword)))
    return { allOf: [{ $id: OWN_ID, ...own }, bounds] }
  const parts: unknown[] = Array.isArray(own.allOf) ? own.allOf : []
  return { ...own, allOf: [...parts, bounds] }
}
