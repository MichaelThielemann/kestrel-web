import { ACCEPT_KEYWORD, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { mediaAcceptPatterns } from "./app/utils/media-accept";
import type { SerializedField } from "./app/types/kestrel";
import { fieldsSchema, isMediaAccept, marksReferences, serializedFields, type StatedKeywords } from "./block-schema";
import { itemsBounds, numberBounds, textBounds } from "./bound-keywords";
import { adminTypeForStorage, STORAGE_FIELD_TYPES, type FieldTypes, type FieldTypesModel, type StorageFieldType } from "./field-types";

type Schema = Record<string, unknown>;

const MEDIA_TARGET = "media";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldTypeName(field: unknown): string | undefined {
  if (typeof field === "string") return field;
  return isObject(field) && typeof field.type === "string" ? field.type : undefined;
}

function overrideOf(collectionsUi: Record<string, unknown> | undefined, collection: string, field: string): Record<string, unknown> | undefined {
  const ui = collectionsUi?.[collection];
  const overrides: unknown = isObject(ui) ? ui.fieldOverrides : undefined;
  const override: unknown = isObject(overrides) ? overrides[field] : undefined;
  return isObject(override) ? override : undefined;
}

function isStorageType(type: string | undefined): type is StorageFieldType {
  return type !== undefined && (STORAGE_FIELD_TYPES as readonly string[]).includes(type);
}

function shownAs(raw: unknown, override: Record<string, unknown> | undefined): { stored: StorageFieldType; type: string; options: unknown } | undefined {
  const stored = fieldTypeName(raw);
  if (!isStorageType(stored)) return undefined;
  const overridden = override?.type;
  return { stored, type: typeof overridden === "string" ? overridden : adminTypeForStorage(stored), options: override?.options };
}

const SHIPPED_SCHEMAS = new Set(["settings.navigation", "redirects.rules"]);

const ROW_KEYWORDS: StatedKeywords = { values: false, bounds: false };

function repeaterSchema(options: unknown, fieldTypes: FieldTypes, where: string): Schema | undefined {
  const bounds = itemsBounds(options);
  const rows = SHIPPED_SCHEMAS.has(where) ? {} : fieldsSchema(serializedFields(isObject(options) ? options.fields : undefined), fieldTypes, where, ROW_KEYWORDS);
  if (Object.keys(rows).length === 0) return withNull("array", bounds);
  return { ...(Object.keys(bounds).length === 0 ? {} : { type: ["array", "null"], ...bounds }), items: rows };
}

function boundsOf(shown: { stored: StorageFieldType; type: string; options: unknown }, fieldTypes: FieldTypes, where: string): Schema | undefined {
  const { stored, type, options } = shown;
  const multiple = isObject(options) && options.multiple === true;
  if (stored === "text" && type === "text") return withNull("string", textBounds(options));
  if (stored === "number" && type === "number") return withNull("number", numberBounds(options));
  if (stored !== "json") return undefined;
  if (type === "media" && multiple) return mediaListSchema(options);
  if (type === "repeater") return repeaterSchema(options, fieldTypes, where);
  if (type === "choice" && multiple) return withNull("array", itemsBounds(options));
  return undefined;
}

function mediaListSchema(options: unknown): Schema {
  const declared: unknown = isObject(options) ? options.accept : undefined;
  const patterns = mediaAcceptPatterns(isMediaAccept(declared) ? declared : undefined);
  const items: Schema = { type: "string", [REF_KEYWORD]: MEDIA_TARGET, ...(patterns === null ? {} : { [ACCEPT_KEYWORD]: patterns }) };
  return { type: ["array", "null"], items, ...itemsBounds(options) };
}

function withNull(type: string, bounds: Schema): Schema | undefined {
  return Object.keys(bounds).length === 0 ? undefined : { type: [type, "null"], ...bounds };
}

/** A collection field that holds files or entries, as the admin shows it, with the type its column stores. */
export interface ReferenceField {
  stored: StorageFieldType;
  field: SerializedField;
}

function referenceField(raw: unknown, override: Record<string, unknown> | undefined, fieldTypes: FieldTypes): ReferenceField | undefined {
  const name = fieldTypeName(raw);
  const declared = name !== undefined && Object.hasOwn(fieldTypes, name) ? fieldTypes[name] : undefined;
  const stored = declared === undefined ? name : declared.storage;
  if (name === undefined || !isStorageType(stored)) return undefined;
  const options = isObject(override?.options) ? { options: override.options } : {};
  const base = { required: false, unique: false };
  if (stored === "ref" && isObject(raw) && typeof raw.to === "string") {
    if (raw.to !== MEDIA_TARGET) return { stored, field: { ...base, type: "relation", single: true, relation: { collection: raw.to, many: false } } };
    return { stored, field: { ...base, type: "media", single: true, options: { accept: "image", ...options.options } } };
  }
  const type = typeof override?.type === "string" ? override.type : name;
  const listed = stored === "json" && (type === "media" || type === "repeater");
  const marked = Object.hasOwn(fieldTypes, type) && marksReferences(fieldTypes[type]?.schema);
  return listed || marked ? { stored, field: { ...base, type, ...options } } : undefined;
}

/**
 * The collection fields that hold files or entries, keyed `<collection>.<field>`: a `ref` field, a `json` field shown
 * as a media field or as a repeater, and a field of a type in `fieldTypes` whose schema marks references. A field whose
 * schema the layer ships has no entry.
 */
export function referenceFields(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>, fieldTypes: FieldTypes = {}): Record<string, ReferenceField> {
  const found: Record<string, ReferenceField> = {};
  for (const [collection, model] of Object.entries(types)) {
    for (const [name, raw] of Object.entries(model.fields)) {
      const key = `${collection}.${name}`;
      const field = SHIPPED_SCHEMAS.has(key) ? undefined : referenceField(raw, overrideOf(collectionsUi, collection, name), fieldTypes);
      if (field !== undefined) found[key] = field;
    }
  }
  return found;
}

/**
 * One schema per collection field, keyed `<collection>.<field>`, that states the bounds the field declares in
 * `collectionsUi.<collection>.fieldOverrides.<field>.options` for the server: `maxLength` of a text field, `min` and
 * `max` of a number field, and `max` of a list a `json` field is shown as (a repeater, a media field or a choice with
 * `multiple`); a media field with `multiple` also states the id of each file as a reference to the media target with its
 * `accept`. The rows of a repeater state, at any depth, the files and entries they refer to, with the `accept` of a
 * media field, and name their required fields with `x-kestrel-filled`; they state no bound and no shape of a value. A
 * row field of a type in `fieldTypes` states the references its schema marks. The fewest entries and the shortest
 * length stay with the admin. A field of a declared field type, and a field with nothing to state, has no entry.
 * Throws for a required row field whose condition the schema cannot state, and for a row field of a type in `fieldTypes`
 * that marks references and holds a `$ref`.
 */
export function fieldBoundSchemas(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>, fieldTypes: FieldTypes = {}): Record<string, Schema> {
  const schemas: Record<string, Schema> = {};
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      const shown = shownAs(raw, overrideOf(collectionsUi, collection, field));
      const schema = shown === undefined ? undefined : boundsOf(shown, fieldTypes, `${collection}.${field}`);
      if (schema !== undefined) schemas[`${collection}.${field}`] = schema;
    }
  }
  return schemas;
}

/**
 * The media types a `ref` field to the media target accepts, keyed `<collection>.<field>`, as the `accept` config of
 * `references-default` takes them: the `accept` of the field's `collectionsUi` override, `"image"` without one. A
 * field that accepts every file (`"any"`, or a single string other than `"image"`) has no entry.
 */
export function referenceAccept(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>): Record<string, string[]> {
  const accept: Record<string, string[]> = {};
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      if (!isObject(raw) || raw.type !== "ref" || raw.to !== MEDIA_TARGET) continue;
      const options = overrideOf(collectionsUi, collection, field)?.options;
      const declared: unknown = isObject(options) ? options.accept : undefined;
      const patterns = mediaAcceptPatterns(declared === undefined ? "image" : isMediaAccept(declared) ? declared : "any");
      if (patterns !== null) accept[`${collection}.${field}`] = patterns;
    }
  }
  return accept;
}
