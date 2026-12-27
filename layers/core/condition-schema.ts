import type { Condition, ConditionRule } from './app/types/kestrel'
import { boundaryCast } from './app/utils/cast'
import { evaluateCondition, siblingField } from './condition'
import './condition-engine'
import { UntranslatablePattern, re2Pattern } from './condition-pattern'

type Schema = Record<string, unknown>

/**
 * A field condition the block schema cannot state in JSON Schema with the meaning the admin gives it, or one the
 * admin cannot evaluate at all. `remedy` says what to change, when the condition itself is at fault.
 */
export class ConditionSchemaError extends Error {
  constructor(
    message: string,
    readonly remedy?: string,
  ) {
    super(message)
  }
}

const PATTERN_REMEDY = 'rewrite the pattern so it is valid with the u flag'
const SHAPE_REMEDY = 'write it as { field, is }, { field, op }, { and: [...] }, { or: [...] } or { not: ... }'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const EMPTY: Schema = { anyOf: [{ type: 'null' }, { const: '' }, { type: 'array', maxItems: 0 }] }
const NEVER: Schema = { not: {} }
const BOUNDS: Record<string, string> = {
  gt: 'exclusiveMinimum',
  gte: 'minimum',
  lt: 'exclusiveMaximum',
  lte: 'maximum',
}

function fieldKey(path: string): string {
  const key = siblingField(path)
  if (key === undefined)
    throw new ConditionSchemaError(`its condition refers to "${path}", which is not a field beside it`)
  return key
}

function checkPattern(key: string, pattern: string): void {
  try {
    new RegExp(pattern, 'u')
  } catch {
    throw new ConditionSchemaError(
      `its condition matches "${key}" against /${pattern}/, which is not a valid pattern with the u flag`,
      PATTERN_REMEDY,
    )
  }
}

const allOf = (schemas: Schema[]): Schema => (schemas.length > 0 ? { allOf: schemas } : {})
const holds = (key: string, value: Schema): Schema => ({ required: [key], properties: { [key]: value } })
const isEmpty = (key: string): Schema => ({ properties: { [key]: EMPTY } })

function schemaPattern(key: string, pattern: string): string {
  checkPattern(key, pattern)
  try {
    return re2Pattern(pattern)
  } catch (error) {
    if (!(error instanceof UntranslatablePattern)) throw error
    throw new ConditionSchemaError(
      `its condition matches "${key}" against /${pattern}/, which the server cannot check: ${error.message}`,
    )
  }
}

function operatorSchema(key: string, op: string, target: unknown): Schema {
  switch (op) {
    case 'eq':
      return holds(key, { const: target })
    case 'ne':
      return { not: holds(key, { const: target }) }
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      if (typeof target !== 'number')
        throw new ConditionSchemaError(
          `its condition compares "${key}" with ${op} to a string, which JSON Schema cannot order`,
        )
      return holds(key, { type: 'number', [BOUNDS[op] ?? op]: target })
    case 'in':
      return Array.isArray(target) && target.length > 0 ? holds(key, { enum: target }) : NEVER
    case 'notIn':
      if (!Array.isArray(target)) return NEVER
      return target.length > 0 ? { not: holds(key, { enum: target }) } : {}
    case 'regexp':
      if (typeof target !== 'string') return NEVER
      return holds(key, { type: 'string', pattern: schemaPattern(key, target) })
    case 'empty':
      return target ? isEmpty(key) : { not: isEmpty(key) }
    default:
      return NEVER
  }
}

function ruleSchema(rule: ConditionRule): Schema {
  const key = fieldKey(rule.field)
  if (rule.is !== undefined) return holds(key, { const: rule.is })
  if (rule.op)
    return allOf(
      Object.entries(rule.op)
        .filter(([, target]) => target !== undefined)
        .map(([op, target]) => operatorSchema(key, op, target)),
    )
  return { not: isEmpty(key) }
}

function withDefault(rule: ConditionRule, defaults: Record<string, unknown>): Schema {
  const schema = ruleSchema(rule)
  const key = fieldKey(rule.field)
  if (defaults[key] === undefined) return schema
  const stored = { required: [key] }
  return evaluateCondition(rule, defaults) ? { anyOf: [{ not: stored }, schema] } : { allOf: [stored, schema] }
}

/**
 * The JSON Schema that an object of field values matches exactly when the admin shows a field with `condition`
 * on it: the same scope (the fields beside it), the same treatment of a missing value, the same operators. A field
 * that is missing has its value in `defaults`, if there is one.
 * Throws {@link ConditionSchemaError} for a condition JSON Schema cannot state with that meaning: a field path
 * outside the object, a `gt`/`gte`/`lt`/`lte` against a string, a pattern that is not valid with the `u` flag, or one that RE2 cannot check with the same meaning (look-around, a
 * back-reference).
 */
export function conditionSchema(condition: Condition, defaults: Record<string, unknown> = {}): Schema {
  const part = (inner: Condition): Schema => conditionSchema(inner, defaults)
  if ('and' in condition) return allOf(condition.and.map(part))
  if ('or' in condition) return condition.or.length > 0 ? { anyOf: condition.or.map(part) } : NEVER
  if ('not' in condition) return { not: part(condition.not) }
  return withDefault(condition, defaults)
}

function shapeProblem(value: unknown): string | undefined {
  if (!isObject(value)) return 'a condition is not an object'
  for (const key of ['and', 'or'] as const) {
    if (!(key in value)) continue
    const list = value[key]
    if (!Array.isArray(list)) return `"${key}" of its condition does not hold a list of conditions`
    for (const item of list) {
      const problem = shapeProblem(item)
      if (problem !== undefined) return problem
    }
    return undefined
  }
  if ('not' in value) return shapeProblem(value.not)
  if (typeof value.field !== 'string') return 'a rule of its condition names no "field"'
  if (value.op !== undefined && !isObject(value.op)) return `"op" of its condition on "${value.field}" is not an object`
  return undefined
}

function checkPatterns(condition: Condition): void {
  if ('and' in condition) return condition.and.forEach(checkPatterns)
  if ('or' in condition) return condition.or.forEach(checkPatterns)
  if ('not' in condition) return checkPatterns(condition.not)
  const pattern = condition.op?.regexp
  if (typeof pattern === 'string') checkPattern(condition.field, pattern)
}

/**
 * Throws {@link ConditionSchemaError} for a `condition` the admin cannot evaluate: one that is not of the condition
 * shape, or one with a `regexp` that is not a valid pattern with the `u` flag, which the admin evaluates it
 * with; a schema holds the same pattern in RE2 syntax. Either would never show its field.
 */
export function checkCondition(condition: unknown): asserts condition is Condition {
  const shape = shapeProblem(condition)
  if (shape !== undefined)
    throw new ConditionSchemaError(`its condition is not one the admin can evaluate: ${shape}`, SHAPE_REMEDY)
  checkPatterns(boundaryCast<Condition>(condition, 'json'))
}
