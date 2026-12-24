import { HIDDEN_BLOCK_KEY, HIDDEN_BLOCK_SCHEMA } from "@michaelthielemann/kestrel-contracts/helpers/blocks";
import { ACCEPT_KEYWORD, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { boundaryCast } from "./app/utils/cast";
import { mediaAcceptPatterns, type MediaAccept } from "./app/utils/media-accept";
import { SAFE_LINK_URL_PATTERN } from "./app/utils/link-url";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";
import { dateRangeMode, dateRangeSchema, TIME_OF_DAY_PATTERN, TIME_PRECISION_REMOVED, TIME_ZONE_FORMAT, zoneFieldProblems, type FieldTypes, type ZoneFieldProblem } from "./field-types";
import { ConditionSchemaError, checkCondition, conditionSchema } from "./condition-schema";
import { itemsBounds, numberBounds, textBounds } from "./field-bounds";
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

function acceptKeyword(field: SerializedField): Schema {
  const patterns = mediaAcceptPatterns(boundaryCast<MediaAccept | undefined>(field.options?.accept, "json"));
  return patterns === null ? {} : { [ACCEPT_KEYWORD]: patterns };
}

function fieldSchema(field: SerializedField, fieldTypes: FieldTypes, where: string): Schema {
  const nullable = (schema: Schema): Schema => ({ anyOf: [schema, { type: "null" }] });
  switch (field.type) {
    case "richtext":
      return nullable({ type: "string", format: "html" });
    case "text":
      return nullable({ type: "string", ...textBounds(field.options) });
    case "media":
    case "relation": {
      const multiple = field.type === "media" ? field.options?.multiple : field.relation?.many;
      const target = field.type === "media" ? "media" : field.relation?.collection;
      const id: Schema = target === undefined ? { type: "string" } : { type: "string", [REF_KEYWORD]: target, ...(field.type === "media" ? acceptKeyword(field) : {}) };
      return multiple ? nullable({ type: "array", items: id, ...(field.type === "media" ? itemsBounds(field.options) : {}) }) : nullable(id);
    }
    case "slug":
      return nullable({ type: "string", pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" });
    case "number":
      return nullable({ type: "number", ...numberBounds(field.options) });
    case "datetime":
      if (field.options?.precision === "time") throw new Error(`${where}: ${TIME_PRECISION_REMOVED}`);
      return nullable({ type: "number" });
    case "time":
      return nullable({ type: "string", pattern: TIME_OF_DAY_PATTERN });
    case "timeZone":
      return nullable({ type: "string", format: TIME_ZONE_FORMAT });
    case "dateRange":
      return nullable(dateRangeSchema(field.required, dateRangeMode(field.options)));
    case "boolean":
      return nullable({ type: "boolean" });
    case "choice": {
      const choices = boundaryCast<{ value: string }[] | undefined>(field.options?.choices, "json") ?? [];
      const values = { type: "string", enum: choices.map((c) => c.value) };
      return field.options?.multiple ? nullable({ type: "array", items: values, ...itemsBounds(field.options) }) : nullable(values);
    }
    case "link":
      return nullable(linkValueSchema());
    case "repeater":
      return nullable({ type: "array", items: propsSchema(repeaterFields(field) ?? {}, fieldTypes, where), ...itemsBounds(field.options) });
    default: {
      const custom = fieldTypes[field.type];
      return custom === undefined ? {} : nullable({ ...custom.schema });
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
    return `${where}: the required field "${name}" cannot be checked by the server, because ${error.message}. Use a condition the block schema can state, or make the field optional.`;
  }
  return undefined;
}

function repeaterFields(field: SerializedField): Record<string, SerializedField> | undefined {
  return field.type === "repeater" ? (boundaryCast<Record<string, SerializedField> | undefined>(field.options?.fields, "json") ?? {}) : undefined;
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

function propsSchema(fields: Record<string, SerializedField>, fieldTypes: FieldTypes, where: string, defaults: Record<string, unknown> = {}): Schema {
  const zone = zoneFieldProblems(fields, where, "")[0];
  if (zone !== undefined) throw new Error(zone.message);
  const properties: Record<string, Schema> = {};
  const filled: string[] = [];
  const conditional: Schema[] = [];
  for (const [name, field] of Object.entries(fields)) {
    const problem = conditionProblem(name, field, where);
    if (problem !== undefined) throw new Error(problem);
    const hasDefault = name in defaults && defaultFillsRequired(field);
    const conditionalField = field.required && field.condition !== undefined;
    properties[name] = fieldSchema(conditionalField ? { ...field, required: false } : field, fieldTypes, `${where}, field "${name}"`);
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
  return { type: "object", properties, ...(filled.length ? { [FILLED]: filled } : {}), ...(conditional.length ? { allOf: conditional } : {}), additionalProperties: false };
}

function blockNodeSchema(block: SerializedBlock, fieldTypes: FieldTypes): Schema {
  const slots: Record<string, Schema> = {};
  for (const slot of block.slots ?? []) slots[slot] = { type: "array", items: NODE_REF };
  const props = propsSchema(block.fields, fieldTypes, `Block "${block.name}"`, propDefaults(block.fields));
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
