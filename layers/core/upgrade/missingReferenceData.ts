import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { repeaterRowFields } from "../field-bounds";
import { docsAnchor } from "./ruleHelpers";
import { eachStored, fieldColumns, groupedFindings, listed, located, modelTypes } from "./storedColumns";
import { eachReference } from "./storedReferences";

const RULE = "data/missing-reference";
const MEDIA = "media";
const MEDIA_COLLECTION = "media_items";
const PAGE = 500;

async function storedIdsOf(db: Persistence, collection: string): Promise<ReadonlySet<string> | undefined> {
  const ids = new Set<string>();
  const ensured = await db.ensureCollection(collection, {});
  if (!ensured.ok) return undefined;
  for (let offset = 0; ; offset += PAGE) {
    const page = await db.findMany(collection, {}, { sort: { id: "asc" }, limit: PAGE, offset });
    if (!page.ok) return undefined;
    for (const row of page.value.items) ids.add(row.id);
    if (page.value.items.length < PAGE) return ids;
  }
}

interface RowReference {
  key: string;
  where: string;
  target: string;
  ids: readonly string[];
}

async function rowReferences(db: Persistence, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<RowReference[]> {
  const found: RowReference[] = [];
  for (const [key, fields] of Object.entries(repeaterRowFields(modelTypes(model), collectionsUi))) {
    const [collection = "", field = ""] = key.split(".");
    for (const column of fieldColumns(model, collection, field)) {
      await eachStored(db, column, "json", (id, rows) => {
        for (const row of Array.isArray(rows) ? rows : []) {
          eachReference(fields, row, (path, spec, ids) => {
            const target = spec.type === "media" ? MEDIA : spec.relation?.collection;
            if (target !== undefined && ids.length > 0) found.push({ key: `${key} (${path})`, where: located(id, column.locale), target, ids });
          });
        }
      });
    }
  }
  return found;
}

/**
 * The `data/missing-reference` warnings for a project's stored content: a media or relation field in the rows of a
 * collection's repeater, at any depth, that holds the id of a file or an entry the database does not have. An entry in
 * the trash counts as missing, a file in the trash does not. One warning per row field, naming the documents and locales.
 */
export async function missingReferenceFindings(db: Persistence, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<Finding[]> {
  const references = await rowReferences(db, model, collectionsUi);
  const types = modelTypes(model);
  const known = new Map<string, ReadonlySet<string>>();
  for (const target of new Set(references.map((reference) => reference.target))) {
    const ids = target === MEDIA || types[target]?.kind === "multi" ? await storedIdsOf(db, target === MEDIA ? MEDIA_COLLECTION : target) : undefined;
    if (ids !== undefined) known.set(target, ids);
  }
  const hits = new Map<string, { total: number; where: string[]; target: string }>();
  for (const { key, where, target, ids } of references) {
    const stored = known.get(target);
    const missing = stored === undefined ? 0 : ids.filter((id) => !stored.has(id)).length;
    if (missing === 0) continue;
    const entry = hits.get(key) ?? { total: 0, where: [], target };
    entry.total += missing;
    if (!entry.where.includes(where)) entry.where.push(where);
    hits.set(key, entry);
  }
  return groupedFindings(hits, (key, total, where) => {
    const target = hits.get(key)?.target ?? "";
    return {
      id: `${RULE}:${key}`,
      rule: RULE,
      severity: "warning",
      tier: "data",
      where: { path: key.split(" ")[0] ?? key },
      message: `${total} stored reference(s) in "${key}" point at ${target === MEDIA ? "a file" : `an entry of "${target}"`} that does not exist: ${listed(where)}`,
      suggestion: "open each document in the admin, where a notice names the place, and choose another file or entry or clear the field; the server saves the document either way and keeps the id",
      fix: { kind: "manual" },
      docs: docsAnchor("field-bounds-and-media-types"),
    };
  });
}
