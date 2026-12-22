import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { matchesMediaAccept, mediaAcceptPatterns, type MediaAccept } from "../app/utils/media-accept";
import type { SerializedBlock, SerializedField } from "../app/types/kestrel";
import { mediaListAccept, referenceAccept } from "../field-bounds";
import { blockBodyColumns } from "./blockBodies";
import { projectBlocks } from "./blockBodyData";
import { docsAnchor } from "./ruleHelpers";
import { eachStored, fieldColumns, groupedFindings, isRecord, listed, located, modelTypes, type FieldColumn } from "./storedColumns";

const RULE = "data/media-type";
const MEDIA_COLLECTION = "media_items";
const PAGE = 500;

async function mediaTypes(db: Persistence): Promise<Map<string, string>> {
  const types = new Map<string, string>();
  const ensured = await db.ensureCollection(MEDIA_COLLECTION, { contentType: "string" });
  if (!ensured.ok) return types;
  for (let offset = 0; ; offset += PAGE) {
    const page = await db.findMany(MEDIA_COLLECTION, {}, { sort: { id: "asc" }, limit: PAGE, offset });
    if (!page.ok) return types;
    for (const row of page.value.items) if (typeof row.contentType === "string") types.set(row.id, row.contentType);
    if (page.value.items.length < PAGE) return types;
  }
}

function patternsOf(field: SerializedField): readonly string[] | null {
  return mediaAcceptPatterns(boundaryCast<MediaAccept | undefined>(field.options?.accept, "json"));
}

function repeaterFields(field: SerializedField): Record<string, SerializedField> {
  return boundaryCast<Record<string, SerializedField> | undefined>(field.options?.fields, "json") ?? {};
}

function idsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

type Report = (prop: string, ids: readonly string[], patterns: readonly string[]) => void;

function walkProps(fields: Record<string, SerializedField>, props: unknown, prefix: string, report: Report): void {
  if (!isRecord(props)) return;
  for (const [name, field] of Object.entries(fields)) {
    const value = props[name];
    if (field.type === "media") {
      const patterns = patternsOf(field);
      if (patterns !== null) report(`${prefix}${name}`, idsOf(value), patterns);
    } else if (field.type === "repeater" && Array.isArray(value)) {
      for (const row of value) walkProps(repeaterFields(field), row, `${prefix}${name}.`, report);
    }
  }
}

function walkNodes(blocks: ReadonlyMap<string, SerializedBlock>, nodes: unknown, report: (block: string, prop: string, ids: readonly string[], patterns: readonly string[]) => void): void {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!isRecord(node) || typeof node.type !== "string") continue;
    const type = node.type;
    const block = blocks.get(type);
    if (block !== undefined) walkProps(block.fields, node.props, "", (prop, ids, patterns) => report(type, prop, ids, patterns));
    if (isRecord(node.slots)) for (const slot of Object.values(node.slots)) walkNodes(blocks, slot, report);
  }
}

function acceptText(patterns: readonly string[]): string {
  return patterns.join(", ");
}

/**
 * The `data/media-type` warnings for a project's stored content: a `ref` field to the media target, and a `media` prop of a block in
 * a page body, that holds a file whose type the field's `accept` does not allow (`accept: "image"` is `image/*`, `"any"` allows
 * every file). One warning per field or block prop, naming the documents and locales.
 */
export async function mediaTypeFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<Finding[]> {
  const contentTypes = await mediaTypes(db);
  if (contentTypes.size === 0) return [];
  const hits = new Map<string, { total: number; where: string[]; accept: readonly string[] }>();
  const record = (key: string, id: string, locale: string | null, accept: readonly string[]): void => {
    const entry = hits.get(key) ?? { total: 0, where: [], accept };
    entry.total += 1;
    entry.where.push(located(id, locale));
    hits.set(key, entry);
  };
  const refused = (file: string, patterns: readonly string[]): boolean => {
    const contentType = contentTypes.get(file);
    return contentType !== undefined && !matchesMediaAccept(contentType, patterns);
  };

  for (const [key, patterns] of Object.entries(referenceAccept(modelTypes(model), collectionsUi))) {
    const [collection = "", field = ""] = key.split(".");
    for (const column of fieldColumns(model, collection, field)) {
      await eachStored(db, column, "string", (id, value) => {
        if (typeof value === "string" && refused(value, patterns)) record(key, id, column.locale, patterns);
      });
    }
  }

  for (const [key, patterns] of Object.entries(mediaListAccept(modelTypes(model), collectionsUi))) {
    const [collection = "", field = ""] = key.split(".");
    for (const column of fieldColumns(model, collection, field)) {
      await eachStored(db, column, "json", (id, value) => {
        if (idsOf(value).some((file) => refused(file, patterns))) record(key, id, column.locale, patterns);
      });
    }
  }

  const scanned = await bodyBlocks(root);
  if ("reason" in scanned) return [...findingsOf(hits), notChecked(scanned.reason)];
  const columns = blockBodyColumns(model, (collection) => existsSync(join(root, "schemas", `${collection}.body.json`)));
  for (const column of columns) await scanBodies(db, column, scanned.blocks, refused, record);
  return findingsOf(hits);
}

function notChecked(reason: string): Finding {
  return {
    id: `${RULE}:not-checked`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: "pages.body" },
    message: `the files in the stored page bodies were not checked against the media types the blocks accept: ${reason}`,
    suggestion: "fix the cause (app/blocks/*.vue or shared/field-types.ts) and run kestrel upgrade data again",
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  };
}

function findingsOf(hits: ReadonlyMap<string, { total: number; where: string[]; accept: readonly string[] }>): Finding[] {
  return groupedFindings(new Map([...hits].map(([key, hit]) => [key, { total: hit.total, where: hit.where }])), (key, total, where) => ({
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key.split(" ")[0] ?? key },
    message: `${total} stored file reference(s) in "${key}" point at a file of a type the field does not accept (accepts ${acceptText(hits.get(key)?.accept ?? [])}): ${listed(where)}`,
    suggestion: "open each document in the admin and choose a file of an accepted type; the server refuses to save the document until then",
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  }));
}

async function bodyBlocks(root: string): Promise<{ blocks: Map<string, SerializedBlock> } | { reason: string }> {
  try {
    const { blocks } = await projectBlocks(root);
    return { blocks: new Map(blocks.map((block) => [block.name, block])) };
  } catch (err) {
    return { reason: err instanceof Error ? err.message : String(err) };
  }
}

async function scanBodies(db: Persistence, column: { collection: string; column: string; locale: string | null }, blocks: ReadonlyMap<string, SerializedBlock>, refused: (file: string, patterns: readonly string[]) => boolean, record: (key: string, id: string, locale: string | null, accept: readonly string[]) => void): Promise<void> {
  const target: FieldColumn = { collection: column.collection, field: "body", column: column.column, locale: column.locale };
  await eachStored(db, target, "json", (id, value) => {
    walkNodes(blocks, value, (block, prop, ids, patterns) => {
      if (ids.some((file) => refused(file, patterns))) record(`${column.collection}.body (${block}.${prop})`, id, column.locale, patterns);
    });
  });
}
