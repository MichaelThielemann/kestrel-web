import { schemaWalk, type SchemaWalk } from "@michaelthielemann/kestrel-contracts/helpers/schema-walk";
import { matchesPattern } from "../schema-pattern";
import { isRecord } from "./module-config";

function repeaterFields(override: unknown): Record<string, unknown> | undefined {
  if (!isRecord(override) || override.type !== "repeater" || !isRecord(override.options)) return undefined;
  return isRecord(override.options.fields) ? override.options.fields : undefined;
}

function repeaterHas(override: unknown, names: readonly string[]): boolean {
  const [name, ...deeper] = names;
  const fields = repeaterFields(override);
  if (name === undefined || fields === undefined) return true;
  return Object.hasOwn(fields, name) && repeaterHas(fields[name], deeper);
}

function schemaHas(walk: SchemaWalk, schema: unknown, names: readonly string[], open: ReadonlySet<unknown> = new Set()): boolean {
  if (schema === false) return false;
  const [name, ...deeper] = names;
  if (name === undefined || !isRecord(schema) || open.has(schema)) return true;
  const around = new Set([...open, schema]);
  const same = (part: unknown): boolean => schemaHas(walk, part, names, around);
  return walk.chainOf(schema).every((node) => {
    const unions = [node.anyOf, node.oneOf].filter((union): union is unknown[] => Array.isArray(union));
    if (Array.isArray(node.allOf) && !node.allOf.every(same)) return false;
    if (!unions.every((union) => union.some((branch) => !(isRecord(branch) && branch.type === "null") && same(branch)))) return false;
    if (node.items !== undefined || Array.isArray(node.prefixItems)) {
      const first: unknown[] = Array.isArray(node.prefixItems) ? node.prefixItems : [];
      return [...first.keys(), first.length].some((index) => same(walk.entryOf(node, index)));
    }
    return walk.membersOf(node, name).every((member) => schemaHas(walk, member, deeper));
  });
}

/**
 * Whether a `json` field can hold the member at `path` (`day` or `slots.from`, without the marks of a list), as far as
 * its declaration says: the fields of a repeater, or a schema whose objects are closed (`additionalProperties: false`).
 * A field that declares neither can hold anything.
 */
export function holdsMember(declared: { override: unknown; schema: unknown }, path: string): boolean {
  const names = path.split(".");
  if (repeaterFields(declared.override) !== undefined) return repeaterHas(declared.override, names);
  if (!isRecord(declared.schema)) return true;
  const walk = schemaWalk(declared.schema, matchesPattern);
  return schemaHas(walk, walk.nodes()[0]?.node, names);
}
