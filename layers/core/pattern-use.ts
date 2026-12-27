import { usesRegexp } from './condition'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isField = (value: unknown): value is SerializedField => isRecord(value) && typeof value.type === 'string'

function hasPatternRule(field: SerializedField): boolean {
  const rules: unknown = field.options?.rules
  return Array.isArray(rules) && rules.some((rule: unknown) => isRecord(rule) && typeof rule.pattern === 'string')
}

type Judged = (field: SerializedField) => boolean

const hasRegexpCondition: Judged = (field) => field.condition !== undefined && usesRegexp(field.condition)

function anyField(field: SerializedField, judged: Judged): boolean {
  if (judged(field)) return true
  const rows: unknown = field.options?.fields
  return isRecord(rows) && Object.values(rows).some((row) => isField(row) && anyField(row, judged))
}

const anyOfForm = (
  fields: Record<string, SerializedField>,
  blocks: readonly SerializedBlock[],
  judged: Judged,
): boolean =>
  [fields, ...blocks.map((block) => block.fields)].some((set) =>
    Object.values(set).some((field) => anyField(field, judged)),
  )

/**
 * Whether a form with these fields and blocks judges a pattern, in a `regexp` condition or a `pattern` rule, at any
 * depth of repeater rows: such a form needs the pattern engine before it shows its fields.
 */
export function formUsesPatterns(
  fields: Record<string, SerializedField>,
  blocks: readonly SerializedBlock[] = [],
): boolean {
  return anyOfForm(fields, blocks, (field) => hasRegexpCondition(field) || hasPatternRule(field))
}

/** Whether a condition of the form matches a pattern: without the engine such a form cannot say which fields it shows. */
export function formUsesRegexpConditions(
  fields: Record<string, SerializedField>,
  blocks: readonly SerializedBlock[] = [],
): boolean {
  return anyOfForm(fields, blocks, hasRegexpCondition)
}
