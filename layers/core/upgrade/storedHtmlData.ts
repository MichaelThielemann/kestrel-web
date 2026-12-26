import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import sanitizeHtml from "sanitize-html";
import { collectionFieldSchemas, fieldBoundSchemas } from "../field-bounds";
import { htmlFieldsOf, type FieldTypes, type FieldTypesModel } from "../field-types";
import { docsAnchor } from "./ruleHelpers";
import type { ReferenceSources } from "./storedReferences";
import { columnStorage, eachStored, fieldColumns, isRecord, listed, located, modelTypes } from "./storedColumns";

const RULE = "data/stored-html";

function markupOf(html: string): Map<string, string> {
  const found = new Map<string, string>();
  sanitizeHtml(html, {
    allowedTags: false,
    allowedAttributes: false,
    allowVulnerableTags: true,
    transformTags: {
      "*": (tagName, attribs) => {
        found.set(tagName, `<${tagName}>`);
        for (const [name, value] of Object.entries(attribs)) found.set(name === "rel" ? `${tagName} rel` : `${tagName} ${name}=${value}`, name);
        return { tagName, attribs };
      },
    },
  });
  return found;
}

function removedMarkup(before: unknown, after: unknown): string[] {
  if (before === after) return [];
  if (typeof before === "string" && typeof after === "string") {
    const kept = markupOf(after);
    return [...markupOf(before)].filter(([part]) => !kept.has(part)).map(([, name]) => name);
  }
  if (Array.isArray(before) && Array.isArray(after)) return before.flatMap((entry, index) => removedMarkup(entry, after[index]));
  if (isRecord(before) && isRecord(after)) return Object.entries(before).flatMap(([name, value]) => removedMarkup(value, after[name]));
  return [];
}

interface Cleaning {
  clean: (value: unknown) => unknown;
  close: () => void;
}

async function cleaningOf(root: string, types: Record<string, FieldTypesModel>, key: string, collectionsUi: Record<string, unknown> | undefined, fieldTypes: FieldTypes): Promise<Cleaning | undefined> {
  const html = htmlFieldsOf(types, fieldTypes, fieldBoundSchemas(types, collectionsUi, fieldTypes));
  const [fields] = Object.values(html);
  if (fields === undefined) return undefined;
  const whole = fields.whole.length > 0;
  const validator = await createValidator({ schemas: whole ? {} : collectionFieldSchemas(types, collectionsUi, fieldTypes), maxDepth: 32, maxNodes: 20_000 }, root, silentLogger);
  const clean = (value: unknown): unknown => (whole ? (typeof value === "string" ? validator.sanitizeHtml(value).html : value) : validator.sanitize(key, value));
  return { clean, close: () => validator.close() };
}

/**
 * The `data/stored-html` warnings for a project's stored collection fields: every rich text, in the rows of a repeater
 * and in a field of a declared type as well, that holds markup the server removes at the next save, in every locale.
 * One warning per collection and field, naming the markup, the documents and the locales. A `not-checked` warning names
 * the reason for a field whose schema the server cannot use, and one why the declared types were not read. Page bodies
 * are not read.
 */
export async function storedHtmlFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined, { fieldTypes, unread }: Pick<ReferenceSources, "fieldTypes" | "unread">): Promise<Finding[]> {
  const findings: Finding[] = unread === undefined ? [] : [notChecked(unread)];
  for (const [collection, type] of Object.entries(modelTypes(model))) {
    for (const field of Object.keys(type.fields).sort()) {
      const key = `${collection}.${field}`;
      let cleaning: Cleaning | undefined;
      try {
        cleaning = await cleaningOf(root, { [collection]: { ...type, fields: { [field]: type.fields[field] } } }, key, collectionsUi, fieldTypes);
      } catch (err) {
        findings.push(fieldNotChecked(key, err instanceof Error ? err.message : String(err)));
      }
      if (cleaning === undefined) continue;
      try {
        findings.push(...(await dirtyFindings(db, model, collection, field, fieldTypes, cleaning.clean)));
      } finally {
        cleaning.close();
      }
    }
  }
  return findings;
}

async function dirtyFindings(db: Persistence, model: unknown, collection: string, field: string, fieldTypes: FieldTypes, clean: Cleaning["clean"]): Promise<Finding[]> {
  const where: string[] = [];
  const removed = new Set<string>();
  for (const column of fieldColumns(model, collection, field)) {
    await eachStored(db, column, columnStorage(model, collection, field, fieldTypes), (id, value) => {
      const parts = removedMarkup(value, clean(value));
      if (parts.length === 0) return;
      where.push(located(id, column.locale));
      for (const part of parts) removed.add(part);
    });
  }
  return where.length === 0 ? [] : [finding(`${collection}.${field}`, where, [...removed])];
}

function fieldNotChecked(key: string, reason: string): Finding {
  return {
    id: `${RULE}:${key}:not-checked`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key },
    message: `the stored values in "${key}" were not checked for markup the server removes: ${reason}`,
    suggestion: "fix the cause, which stops the start of the server as well, and run kestrel upgrade data again",
    fix: { kind: "manual" },
    docs: docsAnchor("stored-html"),
  };
}

function notChecked(reason: string): Finding {
  return {
    id: `${RULE}:not-checked`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: "shared/field-types.ts" },
    message: `the stored values of declared field types, in rows as well, were not checked for markup the server removes and for values it refuses: ${reason}`,
    suggestion: "fix the cause (app/blocks/*.vue or shared/field-types.ts) and run kestrel upgrade data again",
    fix: { kind: "manual" },
    docs: docsAnchor("stored-html"),
  };
}

function finding(key: string, where: string[], removed: string[]): Finding {
  return {
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key },
    message: `${where.length} stored value(s) in "${key}" hold markup that the next save of the field removes (${listed(removed)}): ${listed(where)}`,
    suggestion: "check these texts in the admin; a save that changes the field stores it without this markup, and until then a view that renders the text without KestrelRichtext shows it as stored",
    fix: { kind: "manual" },
    docs: docsAnchor("stored-html"),
  };
}
