import { HIDDEN_BLOCK_KEY, HIDDEN_BLOCK_SCHEMA } from "@michaelthielemann/kestrel-contracts/helpers/blocks";
import { ACCEPT_KEYWORD, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { boundaryCast } from "./app/utils/cast";
import { mediaAcceptPatterns, type MediaAccept } from "./app/utils/media-accept";
import { SAFE_LINK_URL_PATTERN } from "./app/utils/link-url";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";
import { declaredPart, declaredSchema, orNull } from "./declared-schema";
import { dateRangeMode, dateRangeSchema, TIME_OF_DAY_PATTERN, TIME_PRECISION_REMOVED, TIME_ZONE_FORMAT, zoneFieldProblems, type FieldTypes, type ZoneFieldProblem } from "./field-types";
import { ConditionSchemaError, checkCondition, conditionSchema } from "./condition-schema";
import { itemsBounds, numberBounds, textBounds } from "./bound-keywords";
import { defaultFillsRequired } from "./prop-default";

type Schema = Record<string, unknown>;

const NODE_REF = { $ref: "#/$defs/node" };
const FILLED = "x-kestrel-filled";
const CHOICE = "x-kestrel-choice";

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

/** Where a set of fields stands: the props of a block, or the rows of a collection field shown as a repeater. */
export type FieldsPlace = "block" | "collection rows";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether `value` has the form of a media field's `accept`: one string or a list of strings. */
export function isMediaAccept(value: unknown): value is MediaAccept {
  return typeof value === "string" || (Array.isArray(value) && value.every((entry) => typeof entry === "string"));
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

/** The bounds `field` declares for its value, whether it is a block prop or a row field: the length of a text, the range and the decimal places of a number with its type, and the entries of a list. */
export function fieldBounds({ type, options, relation }: SerializedField): Schema {
  if (type === "text") return textBounds(options);
  if (type === "number") return numberBounds(options);
  const list = type === "repeater" || (type === "relation" ? relation?.many : (type === "media" || type === "choice") && options?.multiple);
  return list ? itemsBounds(options) : {};
}

/** What a choice field with `options` holds, whether it is a block prop, a row field or a collection field: one of its `choices` or, with `multiple`, a list of them with its bounds. Without `choices` no value is one. */
export function choiceSchema(options: SerializedField["options"]): Schema {
  const choices = boundaryCast<{ value: string }[] | undefined>(options?.choices, "json") ?? [];
  const value: Schema = { type: "string", enum: choices.length === 0 ? [null] : choices.map((choice) => choice.value), [CHOICE]: true };
  return options?.multiple ? { type: "array", items: value, ...itemsBounds(options) } : value;
}

function fieldSchema(field: SerializedField, fieldTypes: FieldTypes, where: string, place: FieldsPlace): Schema {
  switch (field.type) {
    case "richtext":
      return orNull({ type: "string", format: "html" });
    case "text":
      return orNull({ type: "string", ...fieldBounds(field) });
    case "media":
    case "relation": {
      const multiple = field.type === "media" ? field.options?.multiple : field.relation?.many;
      const id: Schema = { type: "string", ...referenceKeywords(field) };
      return orNull(multiple ? { type: "array", items: id, ...fieldBounds(field) } : id);
    }
    case "slug":
      return orNull({ type: "string", pattern: "^([a-z0-9]+(-[a-z0-9]+)*)?$" });
    case "number":
      return orNull(fieldBounds(field));
    case "datetime":
      if (field.options?.precision === "time") throw new Error(`${where}: ${TIME_PRECISION_REMOVED}`);
      return orNull({ type: "number" });
    case "time":
      return orNull({ type: "string", pattern: TIME_OF_DAY_PATTERN });
    case "timeZone":
      return orNull({ type: "string", format: TIME_ZONE_FORMAT });
    case "dateRange":
      return orNull({ ...dateRangeSchema(false, dateRangeMode(field.options)), ...(field.required ? { [FILLED]: ["from", "to"] } : {}) });
    case "boolean":
      return orNull({ type: "boolean" });
    case "choice":
      return orNull(choiceSchema(field.options));
    case "link":
      return orNull(linkValueSchema());
    case "repeater":
      return orNull({ type: "array", items: fieldsSchema(repeaterFields(field) ?? {}, fieldTypes, where, place), ...fieldBounds(field) });
    default: {
      const definition = fieldTypes[field.type];
      if (definition === undefined) return {};
      return place === "block" ? orNull(declaredSchema(definition)) : declaredPart(field.type, definition, where, "row");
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
 * The JSON Schema of an object that holds `fields`, a block's props or one row of a repeater, at any depth: the values
 * and bounds of the fields, their references with the file types they accept, and the required ones. `defaults` are the
 * values the site puts in place of a missing one. Throws, naming `where`, for a required field whose condition the
 * schema cannot state and for a `zoneField` that names no usable field; in a block also for any other condition the
 * admin cannot evaluate, and in the rows of a collection field also for a declared type whose schema holds a `$ref`.
 */
export function fieldsSchema(fields: Record<string, SerializedField>, fieldTypes: FieldTypes, where: string, place: FieldsPlace, defaults: Record<string, unknown> = {}): Schema {
  const zone = zoneFieldProblems(fields, where, "")[0];
  if (zone !== undefined) throw new Error(zone.message);
  const properties: Record<string, Schema> = {};
  for (const [name, field] of Object.entries(fields)) {
    const problem = place === "block" || field.required ? conditionProblem(name, field, where) : undefined;
    if (problem !== undefined) throw new Error(problem);
    const conditionalField = field.required && field.condition !== undefined;
    properties[name] = fieldSchema(conditionalField ? { ...field, required: false } : field, fieldTypes, `${where}, field "${name}"`, place);
  }
  return { type: "object", properties, ...requiredKeywords(fields, defaults), additionalProperties: false };
}

/**
 * The keywords of the schema of an object holding `fields` that name what has to be filled in live content: the required
 * fields, those with a `condition` only where it shows them, and both ends of a conditional date range. Every condition of
 * a required field has to be one {@link conditionSchema} can state.
 */
export function requiredKeywords(fields: Record<string, SerializedField>, defaults: Record<string, unknown> = {}): Schema {
  const filled: string[] = [];
  const conditional: Schema[] = [];
  for (const [name, field] of Object.entries(fields)) {
    if (!field.required) continue;
    const hasDefault = name in defaults && defaultFillsRequired(field);
    const when: Schema[] = [...(field.condition === undefined ? [] : [conditionSchema(field.condition, defaults)]), ...(hasDefault ? [{ required: [name] }] : [])];
    const [first, ...others] = when;
    if (first === undefined) {
      filled.push(name);
      continue;
    }
    const range = field.condition !== undefined && field.type === "dateRange" ? { properties: { [name]: { [FILLED]: ["from", "to"] } } } : {};
    conditional.push({ if: others.length === 0 ? first : { allOf: when }, then: { [FILLED]: [name], ...range } });
  }
  return { ...(filled.length ? { [FILLED]: filled } : {}), ...(conditional.length ? { allOf: conditional } : {}) };
}

function blockNodeSchema(block: SerializedBlock, fieldTypes: FieldTypes): Schema {
  const slots: Record<string, Schema> = {};
  for (const slot of block.slots ?? []) slots[slot] = { type: "array", items: NODE_REF };
  const props = fieldsSchema(block.fields, fieldTypes, `Block "${block.name}"`, "block", propDefaults(block.fields));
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
