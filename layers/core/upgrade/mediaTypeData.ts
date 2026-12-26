import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { matchesMediaAccept } from "../app/utils/media-accept";
import { MEDIA_TARGET, type HeldReference } from "../held-references";
import { docsAnchor } from "./ruleHelpers";
import { groupedFindings, listed } from "./storedColumns";
import { notCheckedFinding, referenceSources, storedReferences } from "./storedReferences";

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

const refusedOnSave = ({ path, field }: HeldReference): boolean => path.length > 1 || field.type !== "media" || field.single === true || field.options?.multiple === true;

/**
 * The `data/media-type` warnings for a project's stored content: a collection field, a field in the rows of a repeater
 * and a prop of a block in a page body that holds a file whose type the field's `accept` does not allow
 * (`accept: "image"` is `image/*`, `"any"` allows every file), also where a declared field type states the `accept`.
 * One warning per field, row field or block prop, naming the documents and locales, and that the server refuses a save
 * because of it where it checks the type: everywhere but in a `json` field shown as a single file.
 */
export async function mediaTypeFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<Finding[]> {
  const contentTypes = await mediaTypes(db);
  if (contentTypes.size === 0) return [];
  const sources = await referenceSources(root);
  const hits = new Map<string, Hit>();
  for await (const { key, where, reference } of storedReferences(db, root, model, collectionsUi, sources)) {
    const { target, id, accept } = reference;
    const contentType = target === MEDIA_TARGET ? contentTypes.get(id) : undefined;
    if (accept === null || contentType === undefined || matchesMediaAccept(contentType, accept)) continue;
    const hit = hits.get(key) ?? { total: 0, where: [], accept, refused: refusedOnSave(reference) };
    hit.total += 1;
    if (!hit.where.includes(where)) hit.where.push(where);
    hits.set(key, hit);
  }
  return [...findingsOf(hits), ...(sources.unread === undefined ? [] : [notCheckedFinding(RULE, "checked against the media types their fields accept", sources.unread)])];
}

interface Hit {
  total: number;
  where: string[];
  accept: readonly string[];
  refused: boolean;
}

function findingsOf(hits: ReadonlyMap<string, Hit>): Finding[] {
  return groupedFindings(new Map([...hits].map(([key, hit]) => [key, { total: hit.total, where: hit.where }])), (key, total, where) => ({
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key.split(" ")[0] ?? key },
    message: `${total} stored file reference(s) in "${key}" point at a file of a type the field does not accept (accepts ${(hits.get(key)?.accept ?? []).join(", ")}): ${listed(where)}`,
    suggestion: `open each document in the admin and choose a file of an accepted type${hits.get(key)?.refused === true ? "; the server refuses to save the document until then" : ""}`,
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  }));
}
