import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Validation } from "@michaelthielemann/kestrel-contracts/validate";
import { bodySchemaSourceOf } from "../body-schema";

const PAGE = 500;

const BODY = "body";

/** A stored column that holds a body validated against the block schema: `body`, or `body__<locale>` for a localized body. */
export interface BodyColumn {
  collection: string;
  column: string;
  locale: string | null;
}

/** What a stored body breaks: a node of a type no block declares, a prop or a slot its block no longer declares, a prop a row of the block no longer declares, or any other mismatch with the block schema. */
export type BodyViolationKind = "unknown-type" | "unexpected-prop" | "unexpected-row-prop" | "unexpected-slot" | "other";

/** One mismatch between a stored body and the block schema. */
export interface BodyViolation {
  collection: string;
  locale: string | null;
  id: string;
  kind: BodyViolationKind;
  /** The type of the node the mismatch sits in, `undefined` when the mismatch is outside any node. */
  type?: string;
  /** The name of the prop or slot no longer declared; one of a row reads `lines.old`, with the props that hold the rows. */
  prop?: string;
  /** The JSON pointer of the mismatch inside its node (`/props/cta/url`), or inside the body when it is outside any node. */
  at: string;
  message: string;
  /** The stored value at the mismatch, kept when it is a finite number. */
  stored?: number;
}

/** Every violation found and the number of documents that hold at least one. */
export interface StoredBodyCheck {
  violations: BodyViolation[];
  documents: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function localesOf(model: Record<string, unknown>): string[] {
  return Array.isArray(model.locales) ? model.locales.filter((locale): locale is string => typeof locale === "string") : [];
}

/** The stored columns of the `body` of `collection`: one per locale when the body is localized, else `body`; none when the model has no collection of that name with a `body`. */
export function bodyColumnsOf(model: unknown, collection: string): BodyColumn[] {
  if (!isRecord(model) || !isRecord(model.types)) return [];
  const type = model.types[collection];
  if (!isRecord(type) || !isRecord(type.fields)) return [];
  const body = type.fields[BODY];
  if (body === undefined) return [];
  const locales = localesOf(model);
  if (isRecord(body) && body.localized === true && locales.length > 0) return locales.map((locale) => ({ collection, column: `${BODY}__${locale}`, locale }));
  return [{ collection, column: BODY, locale: null }];
}

/**
 * The body columns validated against the block schema, by the rule `presetSchemas()` uses: the `body` of `pages`, and
 * of every mounted collection and every single one with `editor: "blocks"` in `collectionsUi` without its own schema
 * (`ownSchema(name)` answers whether one exists), one column per locale when the body is localized.
 */
export function blockBodyColumns(model: unknown, collectionsUi: Readonly<Record<string, unknown>> | undefined, ownSchema: (collection: string) => boolean): BodyColumn[] {
  if (!isRecord(model) || !isRecord(model.types)) return [];
  const types = model.types;
  return Object.keys(types).flatMap((collection) => {
    const type = types[collection];
    if (!isRecord(type) || !isRecord(type.fields)) return [];
    return bodySchemaSourceOf(collection, { ...type, fields: type.fields }, collectionsUi?.[collection], ownSchema) === "blocks" ? bodyColumnsOf(model, collection) : [];
  });
}

function segments(pointer: string): string[] {
  if (pointer === "" || pointer === "/") return [];
  return pointer.slice(1).split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function nodeAt(body: unknown, pointer: string): { type?: string; at: string } {
  const parts = segments(pointer);
  let list: unknown = body;
  let type: string | undefined;
  let nodeEnd = 0;
  let index = 0;
  while (index < parts.length && Array.isArray(list)) {
    const item: unknown = list[Number(parts[index])];
    if (!isRecord(item)) break;
    index += 1;
    if (typeof item.type === "string") {
      type = item.type;
      nodeEnd = index;
    }
    if (parts[index] !== "slots" || index + 1 >= parts.length) break;
    const slots = item.slots;
    const slot = isRecord(slots) ? slots[parts[index + 1] ?? ""] : undefined;
    if (!Array.isArray(slot)) break;
    list = slot;
    index += 2;
  }
  const rest = type === undefined ? parts : parts.slice(nodeEnd);
  return { ...(type === undefined ? {} : { type }), at: rest.length === 0 ? "/" : `/${rest.join("/")}` };
}

function valueAt(body: unknown, pointer: string): unknown {
  let current: unknown = body;
  for (const part of segments(pointer)) {
    if (Array.isArray(current)) current = current[Number(part)];
    else if (isRecord(current)) current = current[part];
    else return undefined;
  }
  return current;
}

const UNKNOWN_TYPE = /^unknown type /;
const UNEXPECTED_PROPERTY = /^unexpected property "(.*)"$/;

const ROW = /^\/props((?:\/[^/]+\/\d+)+)$/;

const NULL_BRANCH = "must be null";

function violationsOf(body: unknown, validation: Validation, where: { collection: string; locale: string | null; id: string }): BodyViolation[] {
  const problems = validation.problems.filter((problem) => problem.message !== NULL_BRANCH || !validation.problems.some((other) => other !== problem && other.path === problem.path));
  return problems.map((problem) => {
    const { type, at } = nodeAt(body, problem.path);
    const node = type === undefined ? {} : { type };
    if (UNKNOWN_TYPE.test(problem.message) && at === "/type") return { ...where, ...node, kind: "unknown-type", at, message: problem.message };
    const prop = UNEXPECTED_PROPERTY.exec(problem.message)?.[1];
    if (prop !== undefined && at === "/props" && type !== undefined) return { ...where, ...node, kind: "unexpected-prop", prop, at, message: problem.message };
    if (prop !== undefined && at === "/slots" && type !== undefined) return { ...where, ...node, kind: "unexpected-slot", prop, at, message: problem.message };
    const row = prop === undefined || type === undefined ? undefined : ROW.exec(at)?.[1];
    if (row !== undefined) return { ...where, ...node, kind: "unexpected-row-prop", prop: [...segments(row).filter((_, index) => index % 2 === 0), prop].join("."), at, message: problem.message };
    const stored = valueAt(body, problem.path);
    return { ...where, ...node, kind: "other", at, message: problem.message, ...(typeof stored === "number" && Number.isFinite(stored) ? { stored } : {}) };
  });
}

/**
 * Validates every stored body in `columns` with `check` (given the collection and the body) and answers the violations, page by page in id order. A
 * `null` or missing body is not checked. With `ensure`, each column is declared with `ensureCollection` first, as a
 * check against a copy of the database does; a collection or page that cannot be read is skipped.
 */
export async function checkStoredBodies(db: Persistence, columns: readonly BodyColumn[], check: (collection: string, body: unknown) => Validation, options: { ensure: boolean }): Promise<StoredBodyCheck> {
  const violations: BodyViolation[] = [];
  const documents = new Set<string>();
  for (const column of columns) {
    if (options.ensure) {
      const ensured = await db.ensureCollection(column.collection, { [column.column]: "json" });
      if (!ensured.ok) continue;
    }
    for (let offset = 0; ; offset += PAGE) {
      const page = await db.findMany(column.collection, {}, { sort: { id: "asc" }, limit: PAGE, offset });
      if (!page.ok) break;
      for (const row of page.value.items) {
        const body: unknown = row[column.column];
        if (body === null || body === undefined) continue;
        const validation = check(column.collection, body);
        if (validation.ok) continue;
        documents.add(`${column.collection}\u0000${row.id}`);
        violations.push(...violationsOf(body, validation, { collection: column.collection, locale: column.locale, id: row.id }));
      }
      if (page.value.items.length < PAGE) break;
    }
  }
  return { violations, documents: documents.size };
}
