import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { LayoutNode, SerializedField } from "./app/types/kestrel";

type FieldShape = Pick<SerializedField, "type" | "options">;

/** The fields one layout leaves out: `repeater` is the dotted path of repeater fields leading to it, empty at the top level. */
export interface LayoutGap {
  repeater: string;
  fields: string[];
}

const NONE: ReadonlySet<string> = new Set();

export function layoutFieldNames(nodes: readonly LayoutNode[], out: Set<string> = new Set()): Set<string> {
  for (const node of nodes) {
    if (node.kind === "row") node.fields.forEach((name) => out.add(name));
    else layoutFieldNames(node.rows, out);
  }
  return out;
}

export function duplicateLayoutFields(nodes: readonly LayoutNode[]): string[] {
  const seen = new Set<string>();
  const duplicated = new Set<string>();
  const visit = (list: readonly LayoutNode[]): void => {
    for (const node of list) {
      if (node.kind === "group") {
        visit(node.rows);
        continue;
      }
      for (const name of node.fields) {
        if (seen.has(name)) duplicated.add(name);
        seen.add(name);
      }
    }
  };
  visit(nodes);
  return [...duplicated];
}

function repeaterParts(field: FieldShape): { fields: Record<string, FieldShape>; layout?: LayoutNode[] } | undefined {
  const options = field.options;
  if (field.type !== "repeater" || !options) return undefined;
  const { fields, fieldLayout } = options;
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) return undefined;
  return { fields: boundaryCast<Record<string, FieldShape>>(fields, "json"), layout: Array.isArray(fieldLayout) ? boundaryCast<LayoutNode[]>(fieldLayout, "json") : undefined };
}

/**
 * The declared fields no layout names. The editor renders only the fields a layout names, so each gap is a field
 * editors cannot reach, and a required one still blocks saving. `layout` undefined means "one field per row": no gap
 * at that level. Repeaters are followed at every depth.
 */
export function layoutGaps(fields: Readonly<Record<string, FieldShape>>, layout: readonly LayoutNode[] | undefined, exempt: ReadonlySet<string> = NONE, repeater = ""): LayoutGap[] {
  const gaps: LayoutGap[] = [];
  if (layout) {
    const named = layoutFieldNames(layout);
    const missing = Object.keys(fields).filter((name) => !named.has(name) && !exempt.has(name));
    if (missing.length) gaps.push({ repeater, fields: missing });
  }
  for (const [name, field] of Object.entries(fields)) {
    const parts = repeaterParts(field);
    if (parts) gaps.push(...layoutGaps(parts.fields, parts.layout, NONE, repeater ? `${repeater}.${name}` : name));
  }
  return gaps;
}

export function quoteNames(names: readonly string[]): string {
  return names.map((name) => `"${name}"`).join(", ");
}
