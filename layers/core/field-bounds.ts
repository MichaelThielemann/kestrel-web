import { ACCEPT_KEYWORD, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { mediaAcceptPatterns } from "./app/utils/media-accept";
import type { SerializedField } from "./app/types/kestrel";
import { choiceSchema, fieldBounds, fieldsSchema, isMediaAccept, linkValueSchema, serializedFields } from "./block-schema";
import { declaredPart, holdsProtected, marksHtml, marksReferences, orNull, shownSchema } from "./declared-schema";
import { itemsBounds, numberBounds, textBounds } from "./bound-keywords";
import { adminTypeForStorage, fieldTypeSchemas, STORAGE_FIELD_TYPES, type FieldTypeDefinition, type FieldTypes, type FieldTypesModel, type StorageFieldType } from "./field-types";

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

interface Shown {
  stored: StorageFieldType;
  type: string;
  options: unknown;
}

function shownAs(raw: unknown, override: Record<string, unknown> | undefined): Shown | undefined {
  const stored = fieldTypeName(raw);
  if (!isStorageType(stored)) return undefined;
  const overridden = override?.type;
  return { stored, type: typeof overridden === "string" ? overridden : adminTypeForStorage(stored), options: override?.options };
}

const SHIPPED_SCHEMAS = new Set(["settings.navigation", "redirects.rules"]);

/** Whether the layer ships the schema of `key`, `<collection>.<field>`, or the project replaces it with a file: the server adds the bounds of `collectionsUi` to it. */
export function hasShippedSchema(key: string): boolean {
  return SHIPPED_SCHEMAS.has(key);
}

const isStated = (schema: Schema): boolean => Object.keys(schema).length > 0;

function listLimits(options: unknown): Schema {
  const rows = rowLimits(serializedFields(isObject(options) ? options.fields : undefined));
  return { ...itemsBounds(options), ...(isStated(rows) ? { items: rows } : {}) };
}

function limitsOf(field: SerializedField): Schema {
  if (field.type === "number") return numberSchema(field.options) ?? {};
  return field.type === "repeater" ? listLimits(field.options) : fieldBounds(field);
}

function rowLimits(fields: Record<string, SerializedField>): Schema {
  const properties = Object.fromEntries(Object.entries(fields).map(([name, field]): [string, Schema] => [name, limitsOf(field)]).filter(([, limits]) => isStated(limits)));
  return isStated(properties) ? { properties } : {};
}

function repeaterSchema(options: unknown, fieldTypes: FieldTypes, where: string): Schema | undefined {
  if (SHIPPED_SCHEMAS.has(where)) return withNull("array", listLimits(options));
  const rows = fieldsSchema(serializedFields(isObject(options) ? options.fields : undefined), fieldTypes, where, "collection rows");
  return { type: ["array", "null"], ...itemsBounds(options), items: rows };
}

const holdsHtml = ({ storage, schema }: FieldTypeDefinition): boolean => storage === "richtext" || marksHtml(schema);

function htmlSchema({ stored, type }: { stored: StorageFieldType; type: string }, fieldTypes: FieldTypes, where: string): Schema | undefined {
  if (type === "richtext") return stored === "richtext" ? undefined : { type: ["string", "null"], format: "html" };
  const definition = Object.hasOwn(fieldTypes, type) ? fieldTypes[type] : undefined;
  return definition === undefined || !holdsHtml(definition) ? undefined : declaredPart(type, definition, where, "field");
}

const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const isMultiple = (options: unknown): options is Record<string, unknown> => isObject(options) && options.multiple === true;

const isChoice = ({ stored, type, options }: Shown): boolean => type === "choice" && (stored === "json" || (stored === "text" && !isMultiple(options)));

function shownChoiceSchema(options: unknown): Schema {
  const choice = choiceSchema(isObject(options) ? options : undefined);
  if (isMultiple(options)) return { ...choice, type: ["array", "null"] };
  return { ...choice, type: ["string", "null"], enum: [...new Set<unknown>([...listOf(choice.enum), null])] };
}

function boundsOf(shown: Shown, fieldTypes: FieldTypes, where: string): Schema | undefined {
  const { stored, type, options } = shown;
  const html = htmlSchema(shown, fieldTypes, where);
  if (html !== undefined) return html;
  if (isChoice(shown)) return shownChoiceSchema(options);
  if (stored === "text" && type === "text") return withNull("string", textBounds(options));
  if (stored === "number" && type === "number") return numberSchema(options);
  if (stored !== "json") return undefined;
  if (type === "media" && isMultiple(options)) return mediaListSchema(options);
  if (type === "repeater") return repeaterSchema(options, fieldTypes, where);
  return undefined;
}

function overriddenSchema(raw: unknown, override: Record<string, unknown> | undefined, fieldTypes: FieldTypes, where: string): Schema | undefined {
  const name = fieldTypeName(raw);
  const definition = name !== undefined && Object.hasOwn(fieldTypes, name) ? fieldTypes[name] : undefined;
  const type = override?.type;
  if (name === undefined || definition === undefined || typeof type !== "string" || type === name) return undefined;
  const as: Shown = { stored: definition.storage, type, options: override?.options };
  const shown = type === "link" ? orNull(linkValueSchema()) : boundsOf(as, fieldTypes, where);
  return shown !== undefined && (isChoice(as) || holdsProtected(shown)) ? shownSchema(name, definition, shown, where) : undefined;
}

function mediaListSchema(options: unknown): Schema {
  const declared: unknown = isObject(options) ? options.accept : undefined;
  const patterns = mediaAcceptPatterns(isMediaAccept(declared) ? declared : undefined);
  const items: Schema = { type: "string", [REF_KEYWORD]: MEDIA_TARGET, ...(patterns === null ? {} : { [ACCEPT_KEYWORD]: patterns }) };
  return { type: ["array", "null"], items, ...itemsBounds(options) };
}

function numberSchema(options: unknown): Schema | undefined {
  const { type, ...bounds } = numberBounds(options);
  return type === "integer" ? { type: [type, "null"], ...bounds } : withNull(type, bounds);
}

function withNull(type: string, bounds: Schema): Schema | undefined {
  return isStated(bounds) ? { type: [type, "null"], ...bounds } : undefined;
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
 * One schema per collection field, keyed `<collection>.<field>`, that states for the server what the field declares in
 * `collectionsUi.<collection>.fieldOverrides.<field>`: `minLength` and `maxLength` of a text field, `min`,
 * `max` and the decimal places of a number field, the `choices` of a `text` or `json` field shown as a choice, and `min`
 * and `max` of a list a `json` field is shown as (a repeater, a media field or a choice with `multiple`). A number field takes whole numbers only, unless it declares
 * `integer: false` or `decimals`. The lower bound of a text or a list spares an empty one. A media field with
 * `multiple` also states the id of each file as a reference to the media target with its `accept`. A row of a repeater
 * is judged like a row in a block, at any depth: the values of its fields, their bounds, references and required
 * fields, and no member but the fields. A text or `json` field shown as `richtext` or as a type in `fieldTypes` that
 * holds HTML states that value, with the positions the server sanitizes (`format: "html"`). For a field whose schema the
 * layer ships, the entry holds the bounds alone.
 * A field the model declares with a type of `fieldTypes` has an entry only where the admin shows it as a choice or as
 * another type that holds a link, HTML, files or entries: the schema of that type together with its own. A field with
 * nothing to state has none.
 * Throws for a required row field whose condition the schema cannot state, for a `zoneField` in a row that names no
 * usable field, for a type in `fieldTypes` whose schema holds a `$ref`, in a row or, where it marks HTML, shown for a text
 * or `json` field, and for a field of a declared type whose marks the type it is shown as does not hold.
 */
export function fieldBoundSchemas(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>, fieldTypes: FieldTypes = {}): Record<string, Schema> {
  const schemas: Record<string, Schema> = {};
  for (const [collection, model] of Object.entries(types)) {
    for (const [field, raw] of Object.entries(model.fields)) {
      const override = overrideOf(collectionsUi, collection, field);
      const key = `${collection}.${field}`;
      const shown = shownAs(raw, override);
      const schema = shown === undefined ? overriddenSchema(raw, override, fieldTypes, key) : boundsOf(shown, fieldTypes, key);
      if (schema !== undefined) schemas[key] = schema;
    }
  }
  return schemas;
}

/** The bounds `collectionsUi` declares for the fields whose schema the layer ships or the project replaces with a file (`settings.navigation`, `redirects.rules`), keyed `<collection>.<field>`: what a server adds to that schema. */
export function shippedFieldBounds(types: Record<string, FieldTypesModel>, collectionsUi?: Record<string, unknown>): Record<string, Schema> {
  const bounds: Record<string, Schema> = {};
  for (const key of SHIPPED_SCHEMAS) {
    const [collection = "", field = ""] = key.split(".");
    const model = types[collection];
    if (model?.fields[field] === undefined) continue;
    Object.assign(bounds, fieldBoundSchemas({ [collection]: { ...model, fields: { [field]: model.fields[field] } } }, collectionsUi));
  }
  return bounds;
}

/**
 * The schema the server checks each collection field with, keyed `<collection>.<field>`: that of its declared or built-in
 * type, and those of `fieldBoundSchemas`, which for a field of a declared type shown as another one hold both.
 */
export function collectionFieldSchemas(types: Record<string, FieldTypesModel>, collectionsUi: Record<string, unknown> | undefined, fieldTypes: FieldTypes): Record<string, Schema> {
  return { ...fieldTypeSchemas(types, fieldTypes, collectionsUi), ...fieldBoundSchemas(types, collectionsUi, fieldTypes) };
}

/** `schemas` with those of `collectionFieldSchemas`; an entry of `schemas` stays unless the field is of a declared or built-in type. */
export function withFieldSchemas<S>(schemas: Record<string, S>, types: Record<string, FieldTypesModel>, collectionsUi: Record<string, unknown> | undefined, fieldTypes: FieldTypes): Record<string, S | Schema> {
  const typed = fieldTypeSchemas(types, fieldTypes, collectionsUi);
  const added = Object.entries(collectionFieldSchemas(types, collectionsUi, fieldTypes)).filter(([key]) => key in typed || !(key in schemas));
  return { ...schemas, ...Object.fromEntries(added) };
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
