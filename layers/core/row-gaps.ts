import { ConditionSchemaError, conditionSchema } from "./condition-schema";
import type { Condition } from "./app/types/kestrel";

type Schema = Record<string, unknown>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCondition(value: unknown): value is Condition {
  return isObject(value) && ("field" in value || "and" in value || "or" in value || "not" in value);
}

function conditionOf(field: Record<string, unknown>, where: string): Schema | undefined {
  if (!isCondition(field.condition)) return undefined;
  try {
    return conditionSchema(field.condition);
  } catch (error) {
    if (!(error instanceof ConditionSchemaError)) throw error;
    throw new Error(`${where}: the required field cannot be checked by the server, because ${error.message}. Use a condition the schema can state, or make the field optional.`, { cause: error });
  }
}

function inside(field: Record<string, unknown>, where: string): Schema | undefined {
  const options = isObject(field.options) ? field.options : {};
  if (field.type === "repeater") {
    const rows = rowGapSchema(options.fields, where);
    return rows === undefined ? undefined : { items: rows };
  }
  return field.type === "dateRange" && field.required === true ? { "x-kestrel-filled": ["from", "to"] } : undefined;
}

/**
 * The keywords that name the required places of one repeater row declared by `fields`, at any depth, for the gap search
 * of `completeness@1`; they refuse nothing on a save. `undefined` when a row has no required place.
 */
export function rowGapSchema(fields: unknown, where: string): Schema | undefined {
  if (!isObject(fields)) return undefined;
  const filled: string[] = [];
  const conditional: Schema[] = [];
  const properties: Record<string, Schema> = {};
  for (const [name, field] of Object.entries(fields)) {
    if (!isObject(field)) continue;
    const at = `${where}, field "${name}"`;
    const nested = inside(field, at);
    const condition = field.required === true ? conditionOf(field, at) : undefined;
    if (condition !== undefined) {
      conditional.push({ if: condition, then: { "x-kestrel-filled": [name], ...(field.type === "dateRange" ? { properties: { [name]: { "x-kestrel-filled": ["from", "to"] } } } : {}) } });
    } else if (field.required === true) {
      filled.push(name);
    }
    if (nested !== undefined && !(condition !== undefined && field.type === "dateRange")) properties[name] = nested;
  }
  if (filled.length === 0 && conditional.length === 0 && Object.keys(properties).length === 0) return undefined;
  return {
    ...(filled.length ? { "x-kestrel-filled": filled } : {}),
    ...(Object.keys(properties).length ? { properties } : {}),
    ...(conditional.length ? { allOf: conditional } : {}),
  };
}
