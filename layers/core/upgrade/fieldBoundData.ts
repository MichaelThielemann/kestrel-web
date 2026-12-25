import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { fieldBoundSchemas } from "../field-bounds";
import { docsAnchor } from "./ruleHelpers";
import { eachStored, fieldColumns, groupedFindings, listed, located, modelTypes } from "./storedColumns";

const RULE = "data/field-bounds";

function limitText(schema: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof schema.maxLength === "number") parts.push(`at most ${schema.maxLength} characters`);
  if (typeof schema.minimum === "number") parts.push(`at least ${schema.minimum}`);
  if (typeof schema.maximum === "number") parts.push(`at most ${schema.maximum}`);
  if (typeof schema.maxItems === "number") parts.push(`at most ${schema.maxItems} items`);
  return parts.join(", ");
}

function storageOf(schema: Record<string, unknown>): "string" | "number" | "json" {
  const declared: unknown = schema.type;
  const type: unknown = Array.isArray(declared) ? declared[0] : declared;
  return type === "string" ? "string" : type === "number" ? "number" : "json";
}

/**
 * The `data/field-bounds` warnings for a project's stored collection fields: every value above the bound its field
 * declares in `collectionsUi` (`maxLength`, `min`, `max`, or `max` of a list), in every locale. One warning per
 * collection and field, naming the documents and locales. Bounds inside page bodies are the `data/block-body` rule's.
 */
export async function fieldBoundFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<Finding[]> {
  const schemas = fieldBoundSchemas(modelTypes(model), collectionsUi);
  if (Object.keys(schemas).length === 0) return [];
  const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, root, silentLogger);
  try {
    return await scanFieldBounds(db, model, schemas, (key, value) => validator.check(key, value).ok);
  } finally {
    validator.close();
  }
}

async function scanFieldBounds(db: Persistence, model: unknown, schemas: Record<string, Record<string, unknown>>, within: (key: string, value: unknown) => boolean): Promise<Finding[]> {
  const hits = new Map<string, { total: number; where: string[] }>();
  for (const [key, schema] of Object.entries(schemas)) {
    const [collection = "", field = ""] = key.split(".");
    for (const column of fieldColumns(model, collection, field)) {
      await eachStored(db, column, storageOf(schema), (id, value) => {
        if (value === null || value === undefined || within(key, value)) return;
        const entry = hits.get(key) ?? { total: 0, where: [] };
        entry.total += 1;
        entry.where.push(located(id, column.locale));
        hits.set(key, entry);
      });
    }
  }
  return groupedFindings(hits, (key, total, where) => ({
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key },
    message: `${total} stored value(s) in "${key}" are outside the bound the field declares (${limitText(schemas[key] ?? {})}): ${listed(where)}`,
    suggestion: "open each document in the admin and shorten, reduce or correct the value; the server refuses to save the document until then, and restoring a version of such content or importing it is refused naming the field",
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  }));
}
