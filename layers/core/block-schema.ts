import { HIDDEN_BLOCK_KEY, HIDDEN_BLOCK_SCHEMA } from "@michaelthielemann/kestrel-contracts/helpers/blocks";
import { ACCEPT_KEYWORD, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { boundaryCast } from "./app/utils/cast";
import { mediaAcceptPatterns, type MediaAccept } from "./app/utils/media-accept";
import { SAFE_LINK_URL_PATTERN } from "./app/utils/link-url";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";
import { dateRangeMode, dateRangeSchema, TIME_OF_DAY_PATTERN, TIME_PRECISION_REMOVED, TIME_ZONE_FORMAT, zoneFieldProblems, type FieldTypes, type ZoneFieldProblem } from "./field-types";
import { ConditionSchemaError, checkCondition, conditionSchema } from "./condition-schema";
import { itemsBounds, numberBounds, textBounds } from "./bound-keywords";
import { defaultFillsRequired } from "./prop-default";

type Schema = Record<string, unknown>;

const NODE_REF = { $ref: "#/$defs/node" };
const FILLED = "x-kestrel-filled";

/** The JSON Schema of a stored link value: its `type` and `label`, the one member its type stores, and an external `url` restricted to `SAFE_LINK_URL_PATTERN`. */
export function linkValueSchema(): Schema {
  return {
    type: "object",
    properties: {
      type: { type: "string", enum: ["internal", "external", "email", "tel"] },
      label: { type: "string" },
      url: { type: "string", pattern: SAFE_LINK_URL_PATTERN },
      email: { type: "string" },
      tel: { type: "string" },
      collection: { type: "string" },
      id: { type: "string" },
      hash: { type: "string" },
    },
    required: ["type"],
    additionalProperties: false,
  };
}

/** What the schema of a set of fields states beside the references of the fields, the file types they accept and the required ones. */
export interface StatedKeywords {
  /** Each field takes only values of its type, and the object holds no member but the fields. */
  values: boolean;
  /** The upper bounds of each field: `maxLength`, `minimum`, `maximum` and `maxItems`. */
  bounds: boolean;
}

const BLOCK_KEYWORDS: StatedKeywords = { values: true, bounds: true };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether `schema` marks a position as holding a reference (`x-kestrel-ref`), at any depth. */
export function marksReferences(schema: unknown): boolean {
  if (Array.isArray(schema)) return schema.some(marksReferences);
  return isObject(schema) && Object.entries(schema).some(([key, value]) => key === REF_KEYWORD || marksReferences(value));
}

/** Whether `value` has the form of a media field's `accept`: one string or a list of strings. */
export function isMediaAccept(value: unknown): value is MediaAccept {
  return typeof value === "string" || (Array.isArray(value) && value.every((entry) => typeof entry === "string"));
}

const DATA_KEYWORDS = new Set(["const", "enum", "default", "examples"]);
const NAMED_SCHEMAS = new Set(["properties", "patternProperties", "dependentSchemas", "$defs", "definitions"]);

function eachSchema<T>(schema: Schema, apply: (part: unknown) => T): [string, unknown, T[]][] {
  return Object.entries(schema).map(([key, value]) => {
    if (DATA_KEYWORDS.has(key)) return [key, value, []];
    if (!NAMED_SCHEMAS.has(key) || !isObject(value)) {
      const applied = apply(value);
      return [key, applied, [applied]];
    }
    const named = Object.entries(value).map(([name, part]): [string, T] => [name, apply(part)]);
    return [key, Object.fromEntries(named), named.map(([, applied]) => applied)];
  });
}

function partRef(schema: unknown): string | undefined {
  if (Array.isArray(schema)) return schema.map(partRef).find((ref) => ref !== undefined);
  if (!isObject(schema)) return undefined;
  if (typeof schema.$ref === "string") return schema.$ref;
  return eachSchema(schema, partRef).flatMap(([, , refs]) => refs).find((ref) => ref !== undefined);
}

function withoutIds(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(withoutIds);
  if (!isObject(schema)) return schema;
  return Object.fromEntries(eachSchema(schema, withoutIds).filter(([key]) => key !== "$id" && key !== "$anchor").map(([key, value]) => [key, value]));
}

function declaredInRow(type: string, schema: Schema, where: string): Schema {
  if (!marksReferences(schema)) return {};
  const ref = partRef(schema);
  if (ref !== undefined) {
    throw new Error(
      `${where}: the rows of a collection field cannot hold the field type "${type}", because its schema refers to another part of itself ("$ref": ${JSON.stringify(ref)}), which cannot be found from inside a row. Write that part in place of the "$ref" in shared/field-types.ts.`,
    );
  }
  return { anyOf: [withoutIds(schema), {}] };
}

function acceptKeyword(field: SerializedField): Schema {
  const declared: unknown = field.options?.accept;
  const patterns = mediaAcceptPatterns(isMediaAccept(declared) ? declared : undefined);
  return patterns === null ? {} : { [ACCEPT_KEYWORD]: patterns };
}

function referenceKeywords(field: SerializedField): Schema {
  const target = field.type === "media" ? "media" : field.relation?.collection;
  return target === undefined ? {} : { [REF_KEYWORD]: target, ...(field.type === "media" ? acceptKeyword(field) : {}) };
}

const isStated = (schema: Schema): boolean => Object.keys(schema).length > 0;
const itemsOf = (items: Schema): Schema => (isStated(items) ? { items } : {});

function fieldSchema(field: SerializedField, fieldTypes: FieldTypes, where: string, stated: StatedKeywords): Schema {
  const shaped = (shape: Schema, keywords: Schema = {}): Schema => (stated.values ? { anyOf: [{ ...shape, ...keywords }, { type: "null" }] } : keywords);
  const bounds = (keywords: Schema): Schema => (stated.bounds ? keywords : {});
  switch (field.type) {
    case "richtext":
      return shaped({ type: "string", format: "html" });
    case "text":
      return shaped({ type: "string" }, bounds(textBounds(field.options)));
    case "media":
    case "relation": {
      const multiple = field.type === "media" ? field.options?.multiple : field.relation?.many;
      const id: Schema = { ...(stated.values ? { type: "string" } : {}), ...referenceKeywords(field) };
      return multiple ? shaped({ type: "array" }, { ...itemsOf(id), ...(field.type === "media" ? bounds(itemsBounds(field.options)) : {}) }) : shaped({}, id);
    }
    case "slug":
      return shaped({ type: "string", pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" });
    case "number":
      return shaped({ type: "number" }, bounds(numberBounds(field.options)));
    case "datetime":
      if (stated.values && field.options?.precision === "time") throw new Error(`${where}: ${TIME_PRECISION_REMOVED}`);
      return shaped({ type: "number" });
    case "time":
      return shaped({ type: "string", pattern: TIME_OF_DAY_PATTERN });
    case "timeZone":
      return shaped({ type: "string", format: TIME_ZONE_FORMAT });
    case "dateRange":
      return shaped(dateRangeSchema(false, dateRangeMode(field.options)), field.required ? { [FILLED]: ["from", "to"] } : {});
    case "boolean":
      return shaped({ type: "boolean" });
    case "choice": {
      const choices = boundaryCast<{ value: string }[] | undefined>(field.options?.choices, "json") ?? [];
      const values = { type: "string", enum: choices.map((c) => c.value) };
      return field.options?.multiple ? shaped({ type: "array", items: values }, bounds(itemsBounds(field.options))) : shaped(values);
    }
    case "link":
      return shaped(linkValueSchema());
    case "repeater":
      return shaped({ type: "array" }, { ...itemsOf(fieldsSchema(repeaterFields(field) ?? {}, fieldTypes, where, stated)), ...bounds(itemsBounds(field.options)) });
    default: {
      const custom = fieldTypes[field.type]?.schema;
      if (custom === undefined) return {};
      if (stated.values) return shaped({ ...custom });
      return declaredInRow(field.type, custom, where);
    }
  }
}

function conditionProblem(name: string, field: SerializedField, where: string): string | undefined {
  if (field.condition === undefined) return undefined;
  try {
    checkCondition(field.condition);
  } catch (error) {
    if (!(error instanceof ConditionSchemaError)) throw error;
    const remedy = error.remedy === undefined ? "" : ` ${error.remedy.charAt(0).toUpperCase()}${error.remedy.slice(1)}.`;
    return `${where}: the field "${name}" cannot be shown, because ${error.message}.${remedy}`;
  }
  if (!field.required) return undefined;
  try {
    conditionSchema(field.condition);
  } catch (error) {
    if (!(error instanceof ConditionSchemaError)) throw error;
    return `${where}: the required field "${name}" cannot be checked by the server, because ${error.message}. Use a condition the schema can state, or make the field optional.`;
  }
  return undefined;
}

/** The entries of the `fields` a repeater declares that are fields, by name. */
export function serializedFields(fields: unknown): Record<string, SerializedField> {
  if (!isObject(fields)) return {};
  return boundaryCast<Record<string, SerializedField>>(Object.fromEntries(Object.entries(fields).filter(([, field]) => isObject(field))), "json");
}

function repeaterFields(field: SerializedField): Record<string, SerializedField> | undefined {
  return field.type === "repeater" ? serializedFields(field.options?.fields) : undefined;
}

/** A prop condition of a block that `blockSchema()` refuses: the block, the prop (a repeater's prop as `rows.url`) and the message the build fails with. */
export interface BlockConditionProblem {
  block: string;
  field: string;
  message: string;
}

function collectProblems(fields: Record<string, SerializedField>, block: string, where: string, prefix: string, into: BlockConditionProblem[]): void {
  for (const [name, field] of Object.entries(fields)) {
    const message = conditionProblem(name, field, where);
    if (message !== undefined) into.push({ block, field: `${prefix}${name}`, message });
    const nested = repeaterFields(field);
    if (nested !== undefined) collectProblems(nested, block, `${where}, field "${name}"`, `${prefix}${name}.`, into);
  }
}

/** Every prop condition of `blocks` that `blockSchema()` refuses, one entry per block and prop, in the words the build fails with. */
export function blockConditionProblems(blocks: readonly SerializedBlock[]): BlockConditionProblem[] {
  const problems: BlockConditionProblem[] = [];
  for (const block of blocks) collectProblems(block.fields, block.name, `Block "${block.name}"`, "", problems);
  return problems;
}

/** A `zoneField` of a block that `blockSchema()` refuses: the block, the prop (a repeater's prop as `rows.start`), the problem code and the message the build fails with. */
export interface BlockZoneFieldProblem extends ZoneFieldProblem {
  block: string;
}

function collectZoneProblems(fields: Record<string, SerializedField>, block: string, where: string, prefix: string, into: BlockZoneFieldProblem[]): void {
  for (const problem of zoneFieldProblems(fields, where, prefix)) into.push({ ...problem, block });
  for (const [name, field] of Object.entries(fields)) {
    const nested = repeaterFields(field);
    if (nested !== undefined) collectZoneProblems(nested, block, `${where}, field "${name}"`, `${prefix}${name}.`, into);
  }
}

/** Every `zoneField` of `blocks` that names no usable field, one entry per block and prop, in the words the build fails with. */
export function blockZoneFieldProblems(blocks: readonly SerializedBlock[]): BlockZoneFieldProblem[] {
  const problems: BlockZoneFieldProblem[] = [];
  for (const block of blocks) collectZoneProblems(block.fields, block.name, `Block "${block.name}"`, "", problems);
  return problems;
}

function propDefaults(fields: Record<string, SerializedField>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).flatMap(([name, field]) => (field.default === undefined ? [] : [[name, field.default]])));
}

/**
 * The JSON Schema of an object that holds `fields`, a block's props or one row of a repeater, at any depth: the
 * references of the fields, the file types they accept, the required fields, and what `stated` adds. `defaults` are the
 * values the site puts in place of a missing one. Without anything to state and without `stated.values` it is empty.
 * Throws, naming `where`, for a required field whose condition the schema cannot state, and with `stated.values` also
 * for any other condition the admin cannot evaluate and for a `zoneField` that names no usable field, without it also
 * for a declared type that marks references and holds a `$ref`.
 */
export function fieldsSchema(fields: Record<string, SerializedField>, fieldTypes: FieldTypes, where: string, stated: StatedKeywords, defaults: Record<string, unknown> = {}): Schema {
  const zone = stated.values ? zoneFieldProblems(fields, where, "")[0] : undefined;
  if (zone !== undefined) throw new Error(zone.message);
  const properties: Record<string, Schema> = {};
  const filled: string[] = [];
  const conditional: Schema[] = [];
  for (const [name, field] of Object.entries(fields)) {
    const problem = stated.values || field.required ? conditionProblem(name, field, where) : undefined;
    if (problem !== undefined) throw new Error(problem);
    const hasDefault = name in defaults && defaultFillsRequired(field);
    const conditionalField = field.required && field.condition !== undefined;
    const schema = fieldSchema(conditionalField ? { ...field, required: false } : field, fieldTypes, `${where}, field "${name}"`, stated);
    if (stated.values || isStated(schema)) properties[name] = schema;
    if (!field.required) continue;
    const when: Schema[] = [...(field.condition === undefined ? [] : [conditionSchema(field.condition, defaults)]), ...(hasDefault ? [{ required: [name] }] : [])];
    const [first, ...others] = when;
    if (first === undefined) {
      filled.push(name);
      continue;
    }
    const range = conditionalField && field.type === "dateRange" ? { properties: { [name]: { [FILLED]: ["from", "to"] } } } : {};
    conditional.push({ if: others.length === 0 ? first : { allOf: when }, then: { [FILLED]: [name], ...range } });
  }
  return {
    ...(stated.values ? { type: "object" } : {}),
    ...(stated.values || isStated(properties) ? { properties } : {}),
    ...(filled.length ? { [FILLED]: filled } : {}),
    ...(conditional.length ? { allOf: conditional } : {}),
    ...(stated.values ? { additionalProperties: false } : {}),
  };
}

function blockNodeSchema(block: SerializedBlock, fieldTypes: FieldTypes): Schema {
  const slots: Record<string, Schema> = {};
  for (const slot of block.slots ?? []) slots[slot] = { type: "array", items: NODE_REF };
  const props = fieldsSchema(block.fields, fieldTypes, `Block "${block.name}"`, BLOCK_KEYWORDS, propDefaults(block.fields));
  return {
    type: "object",
    properties: {
      id: { type: "string" },
      type: { const: block.name },
      props,
      slots: { type: "object", properties: slots, additionalProperties: false },
      [HIDDEN_BLOCK_KEY]: { ...HIDDEN_BLOCK_SCHEMA },
    },
    required: ["type"],
    ...(FILLED in props ? { [FILLED]: ["props"] } : {}),
    "x-kestrel-filled-unless": { properties: { [HIDDEN_BLOCK_KEY]: { const: true } }, required: [HIDDEN_BLOCK_KEY] },
    additionalProperties: false,
  };
}

export function blockSchema(blocks: readonly SerializedBlock[], fieldTypes: FieldTypes = {}): Schema {
  const $defs: Record<string, Schema> = { node: { oneOf: blocks.map((b) => ({ $ref: `#/$defs/${b.name}` })) } };
  for (const block of blocks) $defs[block.name] = blockNodeSchema(block, fieldTypes);
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $comment: "Generated by kestrel-web from app/blocks/*.vue on every build - do not edit",
    $id: "pages.body",
    type: "array",
    items: NODE_REF,
    $defs,
  };
}
