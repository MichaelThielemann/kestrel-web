import type { Condition } from "../app/types/kestrel";
import { boundaryCast } from "../app/utils/cast";
import { ConditionSchemaError, checkConditionPatterns } from "../condition-schema";
import { isRecord } from "./module-config";

function nestedFields(field: Record<string, unknown>): Record<string, unknown> | undefined {
  if (isRecord(field.fields)) return field.fields;
  const options = field.options;
  return isRecord(options) && isRecord(options.fields) ? options.fields : undefined;
}

function shapeProblem(value: unknown): string | undefined {
  if (!isRecord(value)) return "a condition is not an object";
  for (const key of ["and", "or"] as const) {
    if (!(key in value)) continue;
    const list = value[key];
    if (!Array.isArray(list)) return `"${key}" of its condition does not hold a list of conditions`;
    for (const item of list) {
      const problem = shapeProblem(item);
      if (problem !== undefined) return problem;
    }
    return undefined;
  }
  if ("not" in value) return shapeProblem(value.not);
  if (typeof value.field !== "string") return 'a rule of its condition names no "field"';
  if (value.op !== undefined && !isRecord(value.op)) return `"op" of its condition on "${value.field}" is not an object`;
  return undefined;
}

function conditionProblem(condition: unknown): string | undefined {
  const shape = shapeProblem(condition);
  if (shape !== undefined) return `its condition is not one the admin can evaluate: ${shape}; write it as { field, is }, { field, op }, { and: [...] }, { or: [...] } or { not: ... }`;
  try {
    checkConditionPatterns(boundaryCast<Condition>(condition, "json"));
  } catch (error) {
    if (!(error instanceof ConditionSchemaError)) throw error;
    return `${error.message}; rewrite the pattern so it is valid with the u flag`;
  }
  return undefined;
}

function walk(fields: Record<string, unknown>, path: string, found: string[], collection: string): void {
  for (const [name, field] of Object.entries(fields)) {
    if (!isRecord(field)) continue;
    const at = path ? `${path}.${name}` : name;
    if (field.condition !== undefined) {
      const problem = conditionProblem(field.condition);
      if (problem !== undefined) found.push(`collectionsUi "${collection}" field "${at}" cannot be shown, because ${problem}`);
    }
    const nested = nestedFields(field);
    if (nested) walk(nested, at, found, collection);
  }
}

/**
 * The field conditions in the `fieldOverrides` of `collectionsUi`, the one place a collection field gets a
 * condition, that the admin cannot evaluate: a condition of the wrong shape, or a `regexp` that is not a valid
 * pattern with the `u` flag, which the admin evaluates it with, so the field would never show. Each message names
 * the collection and the field, a nested one as `items.note`.
 */
export function conditionPatternProblems(collectionsUi: Record<string, unknown> | undefined): string[] {
  const found: string[] = [];
  for (const [name, ui] of Object.entries(collectionsUi ?? {})) {
    if (isRecord(ui) && isRecord(ui.fieldOverrides)) walk(ui.fieldOverrides, "", found, name);
  }
  return found;
}
