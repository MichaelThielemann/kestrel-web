import { ACCEPT_KEYWORD, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { mediaAcceptPatterns, type MediaAccept } from "./app/utils/media-accept";
import { rowGapSchema } from "./row-gaps";
import { adminTypeForStorage, STORAGE_FIELD_TYPES, type FieldTypesModel, type StorageFieldType } from "./field-types";

type Schema = Record<string, unknown>;

const MEDIA_TARGET = "media";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A bound a field declares as a count: a positive whole number, anything else is no bound. */
export function itemBound(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

/** A bound a field declares as a length: a non-negative whole number, anything else is no bound. */
export function lengthBound(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** A bound a field declares as a value of a number: any finite number, anything else is no bound. */
export function valueBound(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** The JSON Schema keywords the options of a text field state for the server: its longest length. */
export function textBounds(options: unknown): Schema {
  const maxLength = lengthBound(isObject(options) ? options.maxLength : undefined);
  return maxLength === undefined ? {} : { maxLength };
}

/** The JSON Schema keywords the options of a number field state for the server: its smallest and largest value. */
export function numberBounds(options: unknown): Schema {
  const min = valueBound(isObject(options) ? options.min : undefined);
  const max = valueBound(isObject(options) ? options.max : undefined);
  return { ...(min === undefined ? {} : { minimum: min }), ...(max === undefined ? {} : { maximum: max }) };
}

/** The JSON Schema keyword a list field states for the server: the most entries its `max` allows. */
export function itemsBounds(options: unknown): Schema {
  const maxItems = itemBound(isObject(options) ? options.max : undefined);
  return maxItems === undefined ? {} : { maxItems };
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

function repeaterSchema(options: unknown, where: string): Schema | undefined {
  const bounds = itemsBounds(options);
  const rows = SHIPPED_SCHEMAS.has(where) ? undefined : rowGapSchema(isObject(options) ? options.fields : undefined, where);
  if (rows === undefined) return withNull("array", bounds);
  return { ...(Object.keys(bounds).length === 0 ? {} : { type: ["array", "null"], ...bounds }), items: rows };
}

function boundsOf(shown: { stored: StorageFieldType; type: string; options: unknown }, where: string): Schema | undefined {
  const { stored, type, options } = shown;
  const multiple = isObject(options) && options.multiple === true;
  if (stored === "text" && type === "text") return withNull("string", textBounds(options));
  if (stored === "number" && type === "number") return withNull("number", numberBounds(options));
  if (stored !== "json") return undefined;
  if (type === "media" && multiple) return mediaListSchema(options);
  if (type === "repeater") return repeaterSchema(options, where);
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

/**
 * One schema per collection field, keyed `<collection>.<field>`, that states the bounds the field declares in
 * `collectionsUi.<collection>.fieldOverrides.<field>.options` for the server: `maxLength` of a text field, `min` and
 * `max` of a number field, and `max` of a list a `json` field is shown as (a repeater, a media field or a choice with
 * `multiple`); a media field with `multiple` also states the id of each file as a reference to the media target with its
 * `accept`, and a repeater with required row fields names them with `x-kestrel-filled`, so live content has no empty
 * row. The fewest entries and the shortest length stay with the admin. A field of a declared field type, and a field
 * with no bound and no required row field, has no entry.
 */
export function fieldBoundSchemas(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>): Record<string, Schema> {
  const schemas: Record<string, Schema> = {};
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      const shown = shownAs(raw, overrideOf(collectionsUi, collection, field));
      const schema = shown === undefined ? undefined : boundsOf(shown, `${collection}.${field}`);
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

function isMediaAccept(value: unknown): value is MediaAccept {
  return typeof value === "string" || (Array.isArray(value) && value.every((entry) => typeof entry === "string"));
}

/**
 * The media types a `json` field shown as a media field with `multiple` accepts for each of its files, keyed
 * `<collection>.<field>`; a field that accepts every file has no entry.
 */
export function mediaListAccept(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>): Record<string, string[]> {
  const accept: Record<string, string[]> = {};
  for (const [key, schema] of Object.entries(fieldBoundSchemas(types, collectionsUi))) {
    const items: unknown = schema.items;
    const patterns: unknown = isObject(items) ? items[ACCEPT_KEYWORD] : undefined;
    if (Array.isArray(patterns)) accept[key] = patterns.filter((pattern): pattern is string => typeof pattern === "string");
  }
  return accept;
}
