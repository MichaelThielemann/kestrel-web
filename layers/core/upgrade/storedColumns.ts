import { localizedColumn } from "@michaelthielemann/kestrel-contracts/helpers/content-locale";
import type { FieldType as StorageType, Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { FIELD_STORAGE } from "@michaelthielemann/kestrel-content-default/impl";
import { STORAGE_FIELD_TYPES, storageTypeOf, type FieldTypes, type FieldTypesModel } from "../field-types";

const PAGE = 500;
const SHOWN = 10;

/** A stored column of a model field: `<field>` or, when the field is localized, `<field>__<locale>`. */
export interface FieldColumn {
  collection: string;
  field: string;
  column: string;
  locale: string | null;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A content type as `modelTypes()` reads it, `mount` set for a mounted collection. */
export interface StoredType extends FieldTypesModel {
  mount?: true;
}

/** The model's `types`, or an empty record when `model` has none. */
export function modelTypes(model: unknown): Record<string, StoredType> {
  if (!isRecord(model) || !isRecord(model.types)) return {};
  const out: Record<string, StoredType> = {};
  for (const [name, def] of Object.entries(model.types)) if (isRecord(def) && isRecord(def.fields)) out[name] = { kind: def.kind === "single" ? "single" : "multi", ...(def.mount === true ? { mount: true } : {}), fields: def.fields };
  return out;
}

/** The stored columns of the field `collection.field`: one per locale when the model marks it localized. */
export function fieldColumns(model: unknown, collection: string, field: string): FieldColumn[] {
  const spec = modelTypes(model)[collection]?.fields[field];
  const locales = isRecord(model) && Array.isArray(model.locales) ? model.locales.filter((l): l is string => typeof l === "string") : [];
  if (isRecord(spec) && spec.localized === true && locales.length > 0) return locales.map((locale) => ({ collection, field, column: localizedColumn(field, locale), locale }));
  return [{ collection, field, column: field, locale: null }];
}

/** The type the columns of the field `collection.field` store, with `fieldTypes` for a declared one; `json` for a type nothing declares. */
export function columnStorage(model: unknown, collection: string, field: string, fieldTypes: FieldTypes): StorageType {
  const type = storageTypeOf(modelTypes(model)[collection]?.fields[field], fieldTypes);
  const stored = STORAGE_FIELD_TYPES.find((name) => name === type);
  return stored === undefined ? "json" : FIELD_STORAGE[stored];
}

/** The id and stored value of every row of `column`, page by page; a column that cannot be declared or read has none. */
export async function* storedValues(db: Persistence, column: FieldColumn, type: StorageType): AsyncGenerator<{ id: string; value: unknown }> {
  const ensured = await db.ensureCollection(column.collection, { [column.column]: type });
  if (!ensured.ok) return;
  for (let offset = 0; ; offset += PAGE) {
    const page = await db.findMany(column.collection, {}, { sort: { id: "asc" }, limit: PAGE, offset });
    if (!page.ok) return;
    for (const row of page.value.items) yield { id: row.id, value: row[column.column] };
    if (page.value.items.length < PAGE) return;
  }
}

/** Calls `visit` with the id and stored value of every row of `column`, as {@link storedValues} reads them. */
export async function eachStored(db: Persistence, column: FieldColumn, type: StorageType, visit: (id: string, value: unknown) => void): Promise<void> {
  for await (const { id, value } of storedValues(db, column, type)) visit(id, value);
}

/** The document ids and locales as a short list: the first ten, then the count of the rest. */
export function listed(where: readonly string[]): string {
  return `${where.slice(0, SHOWN).join(", ")}${where.length > SHOWN ? `, and ${where.length - SHOWN} more` : ""}`;
}

export function located(id: string, locale: string | null): string {
  return locale === null ? id : `${id} (${locale})`;
}

/** Groups hits by `key` into one finding each. */
export function groupedFindings(hits: ReadonlyMap<string, { total: number; where: string[] }>, make: (key: string, total: number, where: string[]) => Finding): Finding[] {
  return [...hits].map(([key, { total, where }]) => make(key, total, where));
}
