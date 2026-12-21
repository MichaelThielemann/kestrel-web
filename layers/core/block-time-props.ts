import { TIME_OF_DAY_PATTERN } from "./field-type-names";

type Schema = Record<string, unknown>;

function isSchema(value: unknown): value is Schema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unwrapNullable(schema: unknown): Schema | undefined {
  if (!isSchema(schema)) return undefined;
  if (!Array.isArray(schema.anyOf)) return schema;
  return schema.anyOf.find((branch): branch is Schema => isSchema(branch) && branch.type !== "null");
}

function timePathsOf(props: unknown, prefix: string, into: Set<string>): void {
  if (!isSchema(props) || !isSchema(props.properties)) return;
  for (const [name, raw] of Object.entries(props.properties)) {
    const inner = unwrapNullable(raw);
    if (inner === undefined) continue;
    if (inner.pattern === TIME_OF_DAY_PATTERN) into.add(`${prefix}${name}`);
    else if (inner.type === "array") timePathsOf(inner.items, `${prefix}${name}.`, into);
  }
}

/** The props of the block schema that hold a time of day, as `<block type>:<prop>` (a repeater's prop as `rows.start`). */
export function timeOfDayProps(schema: Record<string, unknown>): Set<string> {
  const found = new Set<string>();
  const defs = isSchema(schema.$defs) ? schema.$defs : {};
  for (const [type, block] of Object.entries(defs)) {
    const paths = new Set<string>();
    if (isSchema(block) && isSchema(block.properties)) timePathsOf(block.properties.props, "", paths);
    for (const path of paths) found.add(`${type}:${path}`);
  }
  return found;
}
