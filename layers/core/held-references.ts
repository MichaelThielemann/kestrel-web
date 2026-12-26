import { declaresType, isSchemaNode, resolveSchema, typeTag, type SchemaNode } from "@michaelthielemann/kestrel-contracts/helpers/json-schema";
import { boundaryCast } from "./app/utils/cast";
import { mediaAcceptPatterns, type MediaAccept } from "./app/utils/media-accept";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";
import { isFieldVisible } from "./condition";

/** The target of a reference to a file of the media library. */
export const MEDIA_TARGET = "media";

const REF_KEYWORD = "x-kestrel-ref";
const ACCEPT_KEYWORD = "x-kestrel-accept";

/** The keys and indexes that lead from a document down to a value in it. */
export type ValuePath = readonly (string | number)[];

type Fields = Readonly<Record<string, SerializedField>>;
type Values = Readonly<Record<string, unknown>>;

/** The declared field types, by name, as far as their references are read. */
export type ReferenceTypes = Readonly<Record<string, { schema: Record<string, unknown> }>>;

/** A field its condition takes off screen, with the fields and values its condition reads. */
export interface HiddenField {
  path: ValuePath;
  field: SerializedField;
  beside: Fields;
  values: Values;
}

/** The id of a file or an entry that a field holds. */
export interface HeldReference {
  /** Where the field stands. */
  path: ValuePath;
  field: SerializedField;
  /** The index of the file in a media field that holds a list. */
  item?: number;
  /** `media` for a file, else the collection of the entry. */
  target: string;
  id: string;
  /** The media type patterns the field accepts; `null` where it accepts every file. */
  accept: readonly string[] | null;
  /** The outermost field on the way that a condition hides; absent for a field that is shown. */
  hidden?: HiddenField;
}

/** The id of a file or an entry that a field of a block holds. */
export interface BlockReference extends HeldReference {
  /** The type of the block. */
  block: string;
  /** The keys and indexes that lead from the props of the block down to the field. */
  prop: ValuePath;
  blockId?: string;
}

/** Whether the server refuses a write that carries `reference` while its target does not exist: it does for the one id of a field of the document itself, and keeps every other id as it is. */
export const refusedWhenMissing = ({ path, field }: Pick<HeldReference, "path" | "field">): boolean => path.length === 1 && field.single === true;

type Held = Pick<HeldReference, "item" | "target" | "id" | "accept">;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && value !== "";
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function cellsOf(field: SerializedField): Fields {
  const cells = field.options?.fields;
  return isRecord(cells) ? boundaryCast<Fields>(Object.fromEntries(Object.entries(cells).filter(([, cell]) => isRecord(cell))), "json") : {};
}

function fits(root: SchemaNode, candidate: unknown, value: unknown): boolean {
  const schema = resolveSchema(root, candidate);
  if (schema === undefined) return false;
  const tag = typeTag(schema);
  if (tag !== undefined) return isRecord(value) && value.type === tag;
  return schema.type === undefined || declaresType(schema, value);
}

function markedIn(root: SchemaNode, schema: unknown, value: unknown, into: Map<string, Held>, seen: ReadonlySet<unknown> = new Set()): void {
  const node = resolveSchema(root, schema);
  if (node === undefined || seen.has(schema)) return;
  const within = new Set([...seen, schema]);
  const target = node[REF_KEYWORD];
  if (isId(value) && isId(target)) {
    const patterns = node[ACCEPT_KEYWORD];
    into.set(`${target}/${value}`, { target, id: value, accept: Array.isArray(patterns) ? patterns.filter(isId) : null });
  }
  for (const member of listOf(node.allOf)) markedIn(root, member, value, into, within);
  for (const branch of [...listOf(node.oneOf), ...listOf(node.anyOf)]) if (fits(root, branch, value)) markedIn(root, branch, value, into, within);
  if (Array.isArray(value)) for (const entry of value) markedIn(root, node.items, entry, into);
  if (!isRecord(value)) return;
  const properties = isSchemaNode(node.properties) ? node.properties : {};
  for (const [name, member] of Object.entries(value)) markedIn(root, properties[name] ?? node.additionalProperties, member, into);
}

function heldBy(field: SerializedField, value: unknown, types: ReferenceTypes): Held[] {
  if (field.type === "media" || field.type === "relation") {
    const target = field.type === "media" ? MEDIA_TARGET : field.relation?.collection;
    if (target === undefined) return [];
    const accept = field.type === "media" ? mediaAcceptPatterns(boundaryCast<MediaAccept | undefined>(field.options?.accept, "json")) : null;
    if ((field.type === "media" ? field.options?.multiple : field.relation?.many) !== true) return isId(value) ? [{ target, id: value, accept }] : [];
    return listOf(value).flatMap((id: unknown, item) => (isId(id) ? [{ target, id, accept, ...(field.type === "media" ? { item } : {}) }] : []));
  }
  const schema = Object.hasOwn(types, field.type) ? types[field.type]?.schema : undefined;
  if (schema === undefined) return [];
  const marked = new Map<string, Held>();
  markedIn(schema, schema, value, marked);
  return [...marked.values()];
}

function walk(fields: Fields, values: unknown, scope: Values, types: ReferenceTypes, at: ValuePath, around?: HiddenField): HeldReference[] {
  if (!isRecord(values)) return [];
  return Object.entries(fields).flatMap(([name, field]) => {
    const path = [...at, name];
    const hidden = around ?? (isFieldVisible(field, scope) ? undefined : { path, field, beside: fields, values: scope });
    const value = values[name];
    if (field.type === "repeater") {
      const cells = cellsOf(field);
      return listOf(value).flatMap((row, index) => (isRecord(row) ? walk(cells, row, row, types, [...path, index], hidden) : []));
    }
    return heldBy(field, value, types).map((held) => ({ path, field, ...held, ...(hidden === undefined ? {} : { hidden }) }));
  });
}

/**
 * The files and entries that `fields` hold in `values`, and those in the rows of their repeaters at any depth: of every
 * media and relation field, and at the positions the schema of a declared field type marks with `x-kestrel-ref`. A list
 * in a field that takes one id holds none, nor does one id in a field that takes a list. `at` is where `values` stands
 * in the document.
 */
export function heldReferences(fields: Fields, values: unknown, types: ReferenceTypes, at: ValuePath = []): HeldReference[] {
  return isRecord(values) ? walk(fields, values, values, types, at) : [];
}

/** The files and entries that the blocks in `nodes` hold, and those in their slots at any depth; a block of a type `blocks` does not have is left out. */
export function blockReferences(blocks: ReadonlyMap<string, SerializedBlock>, nodes: unknown, types: ReferenceTypes, at: ValuePath = []): BlockReference[] {
  return listOf(nodes).flatMap((node, index) => {
    if (!isRecord(node) || typeof node.type !== "string") return [];
    const here = [...at, index];
    const block = node.type;
    const fields = blocks.get(block)?.fields ?? {};
    const props = isRecord(node.props) ? node.props : {};
    const defaults = Object.fromEntries(Object.entries(fields).flatMap(([name, field]) => (field.default === undefined || props[name] !== undefined ? [] : [[name, field.default]])));
    const own = walk(fields, props, { ...props, ...defaults }, types, [...here, "props"]);
    const slots = isRecord(node.slots) ? Object.entries(node.slots) : [];
    return [
      ...own.map((reference) => ({ ...reference, block, prop: reference.path.slice(here.length + 1), ...(isId(node.id) ? { blockId: node.id } : {}) })),
      ...slots.flatMap(([slot, children]) => blockReferences(blocks, children, types, [...here, "slots", slot])),
    ];
  });
}
