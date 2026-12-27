import { VALUE_RULES } from '@michaelthielemann/kestrel-contracts/helpers/value-rules'
import { PatternError, compilePattern } from '@michaelthielemann/kestrel-validate-jsonschema/patterns'
import { lengthBound } from './bound-keywords'

/** Why the rules a field declares cannot be used, what corrects them, and the path from the field to it (`rows.code`, empty for the field itself). */
export interface RuleProblem {
  path: string
  cause: string
  hint: string
}

type Found = Omit<RuleProblem, 'path'>

const KINDS_WITHOUT_RULES: ReadonlySet<string> = new Set([
  'slug',
  'number',
  'boolean',
  'datetime',
  'dateRange',
  'time',
  'timeZone',
  'choice',
  'link',
  'media',
  'relation',
  'repeater',
  'json',
])

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== ''

const hasDescription = (value: unknown): boolean =>
  isText(value) || (isObject(value) && Object.values(value).some(isText))

const shown = (value: unknown): string => JSON.stringify(value) ?? String(value)

function patternProblem(
  rule: Record<string, unknown>,
  place: number,
  options: Record<string, unknown>,
): Found | undefined {
  const at = `the pattern in place ${String(place)} of \`rules\``
  if (!hasDescription(rule.description))
    return {
      cause: `${at} has no \`description\``,
      hint: 'add `description`, which says what is allowed, for example "Two capital letters and four digits"',
    }
  if (lengthBound(options.maxLength) === undefined)
    return { cause: `${at} stands without \`maxLength\`, which bounds the time of a match`, hint: 'add `maxLength`' }
  try {
    compilePattern(String(rule.pattern))
  } catch (error) {
    if (!(error instanceof PatternError)) throw error
    return {
      cause: `${at} is no RE2 syntax: ${error.message.replace(/^error parsing regexp: /u, '')}`,
      hint: 'write the pattern in RE2 syntax',
    }
  }
  return undefined
}

function ruleProblem(type: string, rule: unknown, place: number, options: Record<string, unknown>): Found | undefined {
  const isPattern = isObject(rule) && typeof rule.pattern === 'string'
  if (!isPattern && !VALUE_RULES.some((name) => name === rule)) {
    return {
      cause: `\`rules\` names ${shown(rule)}, which is no rule`,
      hint: `use ${VALUE_RULES.join(', ')} or { pattern, description }`,
    }
  }
  if (type === 'richtext' && rule !== 'noEmptyContent')
    return {
      cause: `rich text knows the rule noEmptyContent only, and \`rules\` names ${isPattern ? 'a pattern' : shown(rule)}`,
      hint: 'remove the rule, or use a text field',
    }
  if (isPattern) return patternProblem(rule, place, options)
  if (options.multiline === true && (rule === 'email' || rule === 'url'))
    return { cause: `the rule ${String(rule)} stands beside \`multiline\``, hint: 'remove `multiline` or the rule' }
  return undefined
}

function ownProblem(type: string, options: Record<string, unknown>): Found | undefined {
  const { rules } = options
  if (rules === undefined) return undefined
  if (KINDS_WITHOUT_RULES.has(type))
    return {
      cause: `a ${type} field takes no \`rules\``,
      hint: 'remove `rules`; they stand on text and rich text fields',
    }
  if (type !== 'text' && type !== 'richtext') return undefined
  if (!Array.isArray(rules))
    return { cause: `\`rules\` is ${shown(rules)}, not a list`, hint: "write `rules` as a list, for example ['email']" }
  const seen = new Set<string>()
  for (const [at, rule] of rules.entries()) {
    const found = ruleProblem(type, rule, at + 1, options)
    if (found !== undefined) return found
    const key = isObject(rule) ? shown(rule.pattern) : shown(rule)
    if (seen.has(key)) return { cause: `\`rules\` names ${key} twice`, hint: 'remove one of the two' }
    seen.add(key)
  }
  return undefined
}

/**
 * The first problem of the `rules` of a field of `type` and of each field its rows hold, at any depth: an unknown rule,
 * a rule the kind of field does not know, `email` or `url` beside `multiline`, the same rule twice, and a pattern
 * without a description, without `maxLength` or not in RE2 syntax. A field of a type of the project keeps its own options.
 */
export function valueRuleProblems(type: string, options: unknown, path = ''): RuleProblem[] {
  if (!isObject(options)) return []
  const own = ownProblem(type, options)
  const rows = type === 'repeater' && isObject(options.fields) ? Object.entries(options.fields) : []
  const nested = rows.flatMap(([name, field]) =>
    isObject(field) && typeof field.type === 'string'
      ? valueRuleProblems(field.type, field.options, path === '' ? name : `${path}.${name}`)
      : [],
  )
  return [...(own === undefined ? [] : [{ ...own, path }]), ...nested]
}
