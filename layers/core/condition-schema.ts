import type { Condition, ConditionRule } from "./app/types/kestrel";

type Schema = Record<string, unknown>;

/** A field condition the block schema cannot state in JSON Schema with the meaning the admin gives it. */
export class ConditionSchemaError extends Error {}

const EMPTY: Schema = { anyOf: [{ type: "null" }, { const: "" }, { type: "array", maxItems: 0 }] };
const NEVER: Schema = { not: {} };
const BOUNDS: Record<string, string> = { gt: "exclusiveMinimum", gte: "minimum", lt: "exclusiveMaximum", lte: "maximum" };

function fieldKey(path: string): string {
  const key = path.startsWith("./") ? path.slice(2) : path;
  if (key === "" || key.startsWith("/") || key.startsWith("..") || key.includes("/") || key.includes(".")) {
    throw new ConditionSchemaError(`its condition refers to "${path}", which is not a field beside it`);
  }
  return key;
}

function checkPattern(key: string, pattern: string): void {
  try {
    new RegExp(pattern, "u");
  } catch {
    throw new ConditionSchemaError(`its condition matches "${key}" against /${pattern}/, which is not a valid pattern with the u flag`);
  }
}

const allOf = (schemas: Schema[]): Schema => (schemas.length > 0 ? { allOf: schemas } : {});
const holds = (key: string, value: Schema): Schema => ({ required: [key], properties: { [key]: value } });
const isEmpty = (key: string): Schema => ({ properties: { [key]: EMPTY } });

function operatorSchema(key: string, op: string, target: unknown): Schema {
  switch (op) {
    case "eq":
      return holds(key, { const: target });
    case "ne":
      return { not: holds(key, { const: target }) };
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      if (typeof target !== "number") throw new ConditionSchemaError(`its condition compares "${key}" with ${op} to a string, which JSON Schema cannot order`);
      return holds(key, { type: "number", [BOUNDS[op] ?? op]: target });
    case "in":
      return Array.isArray(target) && target.length > 0 ? holds(key, { enum: target }) : NEVER;
    case "notIn":
      if (!Array.isArray(target)) return NEVER;
      return target.length > 0 ? { not: holds(key, { enum: target }) } : {};
    case "regexp":
      if (typeof target !== "string") return NEVER;
      checkPattern(key, target);
      return holds(key, { type: "string", pattern: target });
    case "empty":
      return target ? isEmpty(key) : { not: isEmpty(key) };
    default:
      return NEVER;
  }
}

function ruleSchema(rule: ConditionRule): Schema {
  const key = fieldKey(rule.field);
  if (rule.is !== undefined) return holds(key, { const: rule.is });
  if (rule.op) return allOf(Object.entries(rule.op).filter(([, target]) => target !== undefined).map(([op, target]) => operatorSchema(key, op, target)));
  return { not: isEmpty(key) };
}

/**
 * The JSON Schema that an object of field values matches exactly when the admin shows a field with `condition`
 * on it: the same scope (the fields beside it), the same treatment of a missing value, the same operators.
 * Throws {@link ConditionSchemaError} for a condition JSON Schema cannot state with that meaning: a field path
 * outside the object, a `gt`/`gte`/`lt`/`lte` against a string, or a pattern that is not valid with the `u` flag.
 */
export function conditionSchema(condition: Condition): Schema {
  if ("and" in condition) return allOf(condition.and.map(conditionSchema));
  if ("or" in condition) return condition.or.length > 0 ? { anyOf: condition.or.map(conditionSchema) } : NEVER;
  if ("not" in condition) return { not: conditionSchema(condition.not) };
  return ruleSchema(condition);
}

/**
 * Throws {@link ConditionSchemaError} for the first `regexp` in `condition` that is not a valid pattern with the
 * `u` flag, which the admin and the server's block schema both evaluate it with: such a condition never shows its
 * field.
 */
export function checkConditionPatterns(condition: Condition): void {
  if ("and" in condition) return condition.and.forEach(checkConditionPatterns);
  if ("or" in condition) return condition.or.forEach(checkConditionPatterns);
  if ("not" in condition) return checkConditionPatterns(condition.not);
  const pattern = condition.op?.regexp;
  if (typeof pattern === "string") checkPattern(condition.field, pattern);
}
