import type { SerializedField } from "../app/types/kestrel";
import { serializedFields } from "../block-schema";
import { isRecord } from "./storedColumns";

/** Takes a media or relation field met in stored values: its path from the outermost fields down, such as `rows.icon`, the field and the ids it holds. */
export type VisitReference = (path: string, field: SerializedField, ids: readonly string[]) => void;

/** The ids a media or relation field stores: one, or a list. */
export function storedIds(value: unknown): string[] {
  if (typeof value === "string") return value === "" ? [] : [value];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry !== "") : [];
}

/** Visits every media and relation field of `values`, which holds `fields`, and of its repeater rows at any depth. */
export function eachReference(fields: Record<string, SerializedField>, values: unknown, visit: VisitReference, prefix = ""): void {
  if (!isRecord(values)) return;
  for (const [name, field] of Object.entries(fields)) {
    const value = values[name];
    if (field.type === "media" || field.type === "relation") visit(`${prefix}${name}`, field, storedIds(value));
    else if (field.type === "repeater" && Array.isArray(value)) {
      for (const row of value) eachReference(serializedFields(field.options?.fields), row, visit, `${prefix}${name}.`);
    }
  }
}
