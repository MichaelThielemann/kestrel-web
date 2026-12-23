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

function schemaHas(schema: unknown, names: readonly string[]): boolean {
  const [name, ...deeper] = names;
  if (name === undefined || !isRecord(schema)) return true;
  const alternatives = [schema.anyOf, schema.oneOf].find((entry): entry is unknown[] => Array.isArray(entry));
  if (alternatives !== undefined) return alternatives.some((alternative) => isRecord(alternative) && alternative.type !== "null" && schemaHas(alternative, names));
  if (isRecord(schema.items)) return schemaHas(schema.items, names);
  const properties = isRecord(schema.properties) ? schema.properties : {};
  if (Object.hasOwn(properties, name)) return schemaHas(properties[name], deeper);
  return schema.additionalProperties !== false;
}

/**
 * Whether a `json` field can hold the member at `path` (`day` or `slots.from`, without the marks of a list), as far as
 * its declaration says: the fields of a repeater, or a schema whose objects are closed (`additionalProperties: false`).
 * A field that declares neither can hold anything.
 */
export function holdsMember(declared: { override: unknown; schema: unknown }, path: string): boolean {
  const names = path.split(".");
  return repeaterFields(declared.override) === undefined ? schemaHas(declared.schema, names) : repeaterHas(declared.override, names);
}
