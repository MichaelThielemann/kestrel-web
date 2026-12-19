import { boundaryCast } from "./app/utils/cast";
import { ADMIN_FIELD_TYPES, BUILTIN_FIELD_TYPE_NAMES } from "./field-type-names";
import type { FieldType, SerializedBlock, SerializedField } from "./app/types/kestrel";

export { BUILTIN_FIELD_TYPE_NAMES };

export const STORAGE_FIELD_TYPES = ["text", "richtext", "number", "boolean", "date", "slug", "json", "enum", "ref"] as const;

export type StorageFieldType = (typeof STORAGE_FIELD_TYPES)[number];

export interface FieldTypeDefinition {
  storage: StorageFieldType;
  schema: Record<string, unknown>;
  empty?: unknown;
}

export type FieldTypes = Record<string, FieldTypeDefinition>;

export interface FieldTypesModel {
  kind: "single" | "multi";
  fields: Record<string, unknown>;
}

export type CustomFieldTypes = Record<string, Record<string, string>>;

const FIELD_TYPE_NAME_PATTERN = /^[a-z][a-zA-Z0-9]*$/;

/** The names of the field types kestrel-web builds in on top of the storage types. */
export type BuiltinFieldType = (typeof BUILTIN_FIELD_TYPE_NAMES)[number];

/** What a `dateRange` field holds: points in time with or without the time of day, or times of day without a date. */
export type DateRangeMode = "datetime" | "date" | "time";

/** The text of a time of day a `dateRange` field in mode `time` stores, `HH:mm`. */
export const TIME_OF_DAY_PATTERN = "^([01][0-9]|2[0-3]):[0-5][0-9]$";

/** The mode of a `dateRange` field from its options; anything but `date` and `time` is `datetime`. */
export function dateRangeMode(options: unknown): DateRangeMode {
  const mode: unknown = isFieldObject(options) ? options.mode : undefined;
  return mode === "date" || mode === "time" ? mode : "datetime";
}

/**
 * The JSON Schema of a `dateRange` value: numbers for `datetime` and `date`, `HH:mm` texts for `time`; `required`
 * makes both ends mandatory. `x-kestrel-ascending` lets a `kestrel-validate-jsonschema` that knows the keyword refuse a
 * `to` before `from`; one that does not ignores it.
 */
export function dateRangeSchema(required = false, mode: DateRangeMode = "datetime"): Record<string, unknown> {
  const value = mode === "time" ? { type: "string", pattern: TIME_OF_DAY_PATTERN } : { type: "number" };
  const end = required ? value : { anyOf: [value, { type: "null" }] };
  return { type: "object", properties: { from: end, to: end }, required: ["from", "to"], additionalProperties: false, "x-kestrel-ascending": ["from", "to"] };
}

/** The definition of each built-in field type, its storage type, schema and empty value. */
export const BUILTIN_FIELD_TYPES: Record<BuiltinFieldType, FieldTypeDefinition> = {
  dateRange: { storage: "json", schema: dateRangeSchema(), empty: { from: null, to: null } },
};

function fieldOverride(collectionsUi: Record<string, unknown> | undefined, collection: string, field: string): Record<string, unknown> | undefined {
  const ui = collectionsUi?.[collection];
  const overrides: unknown = isFieldObject(ui) ? ui.fieldOverrides : undefined;
  const override: unknown = isFieldObject(overrides) ? overrides[field] : undefined;
  return isFieldObject(override) ? override : undefined;
}

function fieldOptions(collectionsUi: Record<string, unknown> | undefined, collection: string, field: string): unknown {
  return fieldOverride(collectionsUi, collection, field)?.options;
}

function withBuiltins(fieldTypes: FieldTypes): FieldTypes {
  return { ...BUILTIN_FIELD_TYPES, ...fieldTypes };
}

const RESERVED_FIELD_TYPE_NAMES = new Set<string>([...STORAGE_FIELD_TYPES, ...ADMIN_FIELD_TYPES]);

const ADMIN_TYPE_FOR_STORAGE: Record<StorageFieldType, FieldType> = {
  text: "text",
  richtext: "richtext",
  number: "number",
  boolean: "boolean",
  date: "datetime",
  slug: "slug",
  json: "json",
  enum: "choice",
  ref: "relation",
};

export function adminTypeForStorage(storage: StorageFieldType): FieldType {
  return ADMIN_TYPE_FOR_STORAGE[storage];
}

function isFieldObject(field: unknown): field is Record<string, unknown> {
  return typeof field === "object" && field !== null && !Array.isArray(field);
}

function fieldTypeName(field: unknown): string | undefined {
  if (typeof field === "string") return field;
  if (!isFieldObject(field)) return undefined;
  return typeof field.type === "string" ? field.type : undefined;
}

export function defineFieldTypes<T extends FieldTypes>(map: T): T {
  for (const [name, definition] of Object.entries(map)) {
    if (!FIELD_TYPE_NAME_PATTERN.test(name)) {
      throw new Error(`field-types: "${name}" must match ${FIELD_TYPE_NAME_PATTERN} (start with a lowercase letter, letters and digits only)`);
    }
    if (RESERVED_FIELD_TYPE_NAMES.has(name)) {
      throw new Error(`field-types: "${name}" is a built-in field type and cannot be redeclared`);
    }
    if (!isFieldObject(definition)) {
      throw new Error(`field-types: "${name}" must be an object with "storage" and "schema"`);
    }
    if (!(STORAGE_FIELD_TYPES as readonly string[]).includes(definition.storage)) {
      throw new Error(`field-types: "${name}" has storage "${String(definition.storage)}" – use one of ${STORAGE_FIELD_TYPES.join(", ")}`);
    }
    if (!isFieldObject(definition.schema)) {
      throw new Error(`field-types: "${name}" needs a JSON-schema fragment object as "schema"`);
    }
  }
  return map;
}

export function customFieldTypes(types: Record<string, FieldTypesModel>, declared: FieldTypes): CustomFieldTypes {
  const fieldTypes = withBuiltins(declared);
  const custom: CustomFieldTypes = {};
  for (const [collection, model] of Object.entries(types)) {
    const fields: Record<string, string> = {};
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw);
      if (type !== undefined && type in fieldTypes) fields[field] = type;
    }
    if (Object.keys(fields).length > 0) custom[collection] = fields;
  }
  return custom;
}

/** The fields of one collection, other than `body`, whose stored value carries HTML that the preset sanitizes on every write. */
export interface HtmlFields {
  /** Fields stored as `richtext` whose type marks no HTML position in a schema: the whole value is sanitized. */
  whole: string[];
  /** Fields of a custom type whose schema marks a position `format: "html"`: those positions are sanitized. */
  bySchema: string[];
}

function marksHtml(schema: unknown): boolean {
  if (Array.isArray(schema)) return schema.some(marksHtml);
  if (!isFieldObject(schema)) return false;
  return schema.format === "html" || Object.values(schema).some(marksHtml);
}

/**
 * Per collection with at least one such field, the fields other than `body` that hold HTML: a field declared
 * `richtext` or of a custom type stored as `richtext` goes to `whole`, a field of a custom type whose schema
 * carries `format: "html"` anywhere goes to `bySchema` instead.
 */
export function htmlFieldsOf(types: Record<string, FieldTypesModel>, fieldTypes: FieldTypes): Record<string, HtmlFields> {
  const result: Record<string, HtmlFields> = {};
  for (const [collection, model] of Object.entries(types)) {
    const fields: HtmlFields = { whole: [], bySchema: [] };
    for (const [field, raw] of Object.entries(model.fields)) {
      if (field === "body") continue;
      const type = fieldTypeName(raw);
      const definition = type === undefined ? undefined : fieldTypes[type];
      if (definition !== undefined && marksHtml(definition.schema)) fields.bySchema.push(field);
      else if ((definition?.storage ?? type) === "richtext") fields.whole.push(field);
    }
    if (fields.whole.length + fields.bySchema.length > 0) result[collection] = { whole: fields.whole.sort(), bySchema: fields.bySchema.sort() };
  }
  return result;
}

export function resolveStorageTypes(types: Record<string, FieldTypesModel>, declared: FieldTypes, where: string): Record<string, FieldTypesModel> {
  const fieldTypes = withBuiltins(declared);
  const resolved: Record<string, FieldTypesModel> = {};
  for (const [collection, model] of Object.entries(types)) {
    const fields: Record<string, unknown> = {};
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw);
      const definition = type === undefined ? undefined : fieldTypes[type];
      if (definition !== undefined) {
        fields[field] = isFieldObject(raw) ? { ...raw, type: definition.storage } : definition.storage;
        continue;
      }
      if (type !== undefined && !(STORAGE_FIELD_TYPES as readonly string[]).includes(type)) {
        throw new Error(
          `${where}: collection field "${collection}.${field}" has unknown field type "${type}" – declare it with defineFieldTypes() and pass it as "fieldTypes"`,
        );
      }
      fields[field] = raw;
    }
    resolved[collection] = { ...model, fields };
  }
  return resolved;
}

function isRequired(field: unknown): boolean {
  return isFieldObject(field) && field.required === true;
}

/**
 * One schema per collection field of a declared or built-in type, keyed `<collection>.<field>`. A `dateRange` field takes
 * its mode from `collectionsUi.<collection>.fieldOverrides.<field>.options.mode`.
 */
export function fieldTypeSchemas(types: Record<string, FieldTypesModel>, declared: FieldTypes, collectionsUi?: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const fieldTypes = withBuiltins(declared);
  const schemas: Record<string, Record<string, unknown>> = {};
  for (const [collection, fields] of Object.entries(customFieldTypes(types, declared))) {
    for (const [field, type] of Object.entries(fields)) {
      const definition = fieldTypes[type];
      if (definition === undefined) continue;
      schemas[`${collection}.${field}`] = type === "dateRange"
        ? dateRangeSchema(isRequired(types[collection]?.fields[field]), dateRangeMode(fieldOptions(collectionsUi, collection, field)))
        : definition.schema;
    }
  }
  return schemas;
}

function nestedFields(field: SerializedField): Record<string, SerializedField> | undefined {
  const fields = field.options?.fields;
  return isFieldObject(fields) ? boundaryCast<Record<string, SerializedField>>(fields, "ast") : undefined;
}

function stampField(field: SerializedField, fieldTypes: FieldTypes): SerializedField {
  const nested = nestedFields(field);
  const withNested = nested === undefined ? field : { ...field, options: { ...field.options, fields: stampFields(nested, fieldTypes) } };
  const definition = fieldTypes[field.type];
  return definition === undefined ? withNested : { ...withNested, storageType: adminTypeForStorage(definition.storage) };
}

export function stampFields(fields: Record<string, SerializedField>, fieldTypes: FieldTypes): Record<string, SerializedField> {
  const stamped: Record<string, SerializedField> = {};
  for (const [name, field] of Object.entries(fields)) stamped[name] = stampField(field, fieldTypes);
  return stamped;
}

function readsInSiteZone(field: SerializedField): boolean {
  if (field.type === "datetime" || field.storageType === "datetime") return true;
  if (field.type === "dateRange") return dateRangeMode(field.options) !== "time";
  const nested = nestedFields(field);
  return nested !== undefined && Object.values(nested).some(readsInSiteZone);
}

/**
 * The block fields, as `<block>.<field>`, that read and write dates in the site time zone: a `datetimeField` of any
 * precision, a field of a declared type stored as `date`, a `dateRangeField` outside mode `time`, or a repeater that
 * holds one of these. `blocks` are stamped with `stampBlockFieldTypes`.
 */
export function siteZoneBlockFields(blocks: readonly SerializedBlock[]): string[] {
  return blocks.flatMap((block) => Object.entries(block.fields).filter(([, field]) => readsInSiteZone(field)).map(([name]) => `${block.name}.${name}`));
}

/**
 * The collection fields, as `<collection>.<field>`, that read and write dates in the site time zone: a field stored as
 * `date`, a `dateRange` field outside mode `time` (its mode from `collectionsUi`), or a field that `collectionsUi`
 * turns into a repeater holding such a field.
 */
export function siteZoneCollectionFields(types: Record<string, FieldTypesModel>, declared: FieldTypes, collectionsUi?: Record<string, unknown>): string[] {
  const fieldTypes = withBuiltins(declared);
  const names: string[] = [];
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      const type = fieldTypeName(raw);
      const definition = type === undefined ? undefined : fieldTypes[type];
      const override = fieldOverride(collectionsUi, collection, field);
      const zoned = type === "dateRange"
        ? dateRangeMode(override?.options) !== "time"
        : (definition?.storage ?? type) === "date" || (override !== undefined && readsInSiteZone(boundaryCast<SerializedField>({ type: override.type ?? type, options: override.options }, "ast")));
      if (zoned) names.push(`${collection}.${field}`);
    }
  }
  return names;
}

export function stampBlockFieldTypes(blocks: readonly SerializedBlock[], fieldTypes: FieldTypes): SerializedBlock[] {
  return blocks.map((block) => ({ ...block, fields: stampFields(block.fields, fieldTypes) }));
}
