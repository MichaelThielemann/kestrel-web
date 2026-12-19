import type { Condition } from "../app/types/kestrel";
import { boundaryCast } from "../app/utils/cast";
import { ConditionSchemaError, checkConditionPatterns } from "../condition-schema";
import { isRecord } from "./module-config";

function nestedFields(field: Record<string, unknown>): Record<string, unknown> | undefined {
  if (isRecord(field.fields)) return field.fields;
  const options = field.options;
  return isRecord(options) && isRecord(options.fields) ? options.fields : undefined;
}

function walk(fields: Record<string, unknown>, path: string, found: string[], collection: string): void {
  for (const [name, field] of Object.entries(fields)) {
    if (!isRecord(field)) continue;
    const at = path ? `${path}.${name}` : name;
    if (isRecord(field.condition)) {
      try {
        checkConditionPatterns(boundaryCast<Condition>(field.condition, "json"));
      } catch (error) {
        if (!(error instanceof ConditionSchemaError)) throw error;
        found.push(`collection "${collection}", field "${at}" cannot be shown, because ${error.message}; rewrite the pattern so it is valid with the u flag`);
      }
    }
    const nested = nestedFields(field);
    if (nested) walk(nested, at, found, collection);
  }
}

/**
 * The field conditions of `collections` and of the `fieldOverrides` in `collectionsUi` whose `regexp` is not a
 * valid pattern with the `u` flag, which the admin evaluates it with: such a field would never show. Each message
 * names the collection and the field.
 */
export function conditionPatternProblems(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
): string[] {
  const found: string[] = [];
  for (const [name, model] of Object.entries(collections)) walk(model.fields, "", found, name);
  for (const [name, ui] of Object.entries(collectionsUi ?? {})) {
    if (isRecord(ui) && isRecord(ui.fieldOverrides)) walk(ui.fieldOverrides, "", found, name);
  }
  return found;
}
