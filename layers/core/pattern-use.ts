import { usesRegexp } from "./condition";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isField = (value: unknown): value is SerializedField => isRecord(value) && typeof value.type === "string";

function hasPatternRule(field: SerializedField): boolean {
  const rules: unknown = field.options?.rules;
  return Array.isArray(rules) && rules.some((rule: unknown) => isRecord(rule) && typeof rule.pattern === "string");
}

function fieldUsesPatterns(field: SerializedField): boolean {
  if (field.condition !== undefined && usesRegexp(field.condition)) return true;
  if (hasPatternRule(field)) return true;
  const rows: unknown = field.options?.fields;
  return isRecord(rows) && Object.values(rows).some((row) => isField(row) && fieldUsesPatterns(row));
}

/**
 * Whether a form with these fields and blocks judges a pattern, in a `regexp` condition or a `pattern` rule, at any
 * depth of repeater rows: such a form needs the pattern engine before it shows its fields.
 */
export function formUsesPatterns(fields: Record<string, SerializedField>, blocks: readonly SerializedBlock[] = []): boolean {
  return [fields, ...blocks.map((block) => block.fields)].some((set) => Object.values(set).some(fieldUsesPatterns));
}
