import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { MEDIA_TARGET, refusedWhenMissing } from "../held-references";
import { docsAnchor } from "./ruleHelpers";
import { listed, modelTypes } from "./storedColumns";
import { notCheckedFinding, referenceSources, storedReferences } from "./storedReferences";

const RULE = "data/missing-reference";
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

interface Hit {
  total: number;
  where: string[];
  target: string;
  refused: boolean;
}

function hitFinding(key: string, { total, where, target, refused }: Hit): Finding {
  const save = refused ? "the server refuses every save that carries the field until then" : "the server saves the document either way and keeps the id";
  return {
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key.split(" ")[0] ?? key },
    message: `${total} stored reference(s) in "${key}" point at ${target === MEDIA_TARGET ? "a file" : `an entry of "${target}"`} that does not exist: ${listed(where)}`,
    suggestion: `open each document in the admin, where a notice names the place, and choose another file or entry or remove the reference; ${save}`,
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  };
}

/**
 * The `data/missing-reference` warnings for a project's stored content: a collection field, a field in the rows of a
 * repeater and a prop of a block in a page body, also of a declared field type, that holds the id of a file or an entry
 * the database does not have. An entry in the trash counts as missing, a file in the trash does not. One warning per
 * field, row field or block prop, naming the documents and locales and whether the server refuses a save because of it.
 */
export async function missingReferenceFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<Finding[]> {
  const types = modelTypes(model);
  const sources = await referenceSources(root);
  const known = new Map<string, Promise<ReadonlySet<string> | undefined>>();
  const idsOf = (target: string): Promise<ReadonlySet<string> | undefined> => {
    const stored = known.get(target) ?? (target === MEDIA_TARGET || types[target]?.kind === "multi" ? storedIdsOf(db, target === MEDIA_TARGET ? MEDIA_COLLECTION : target) : Promise.resolve(undefined));
    known.set(target, stored);
    return stored;
  };
  const hits = new Map<string, Hit>();
  for await (const { key, where, reference } of storedReferences(db, root, model, collectionsUi, sources)) {
    const { target, id } = reference;
    const stored = await idsOf(target);
    if (stored === undefined || stored.has(id)) continue;
    const hit = hits.get(key) ?? { total: 0, where: [], target, refused: refusedWhenMissing(reference) };
    hit.total += 1;
    if (!hit.where.includes(where)) hit.where.push(where);
    hits.set(key, hit);
  }
  const findings = [...hits].map(([key, hit]) => hitFinding(key, hit));
  return sources.unread === undefined ? findings : [...findings, notCheckedFinding(RULE, "looked up", sources.unread)];
}
