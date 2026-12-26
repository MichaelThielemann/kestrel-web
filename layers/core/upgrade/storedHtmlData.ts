import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import sanitizeHtml from "sanitize-html";
import { collectionFieldSchemas, fieldBoundSchemas } from "../field-bounds";
import { htmlFieldsOf } from "../field-types";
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

/**
 * The `data/stored-html` warnings for a project's stored collection fields: every rich text, in the rows of a repeater
 * and in a field of a declared type as well, that holds markup the server removes at the next save, in every locale.
 * One warning per collection and field, naming the markup, the documents and the locales, and one that names why the
 * declared types were not read. Page bodies are not read.
 */
export async function storedHtmlFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined, { fieldTypes, unread }: Pick<ReferenceSources, "fieldTypes" | "unread">): Promise<Finding[]> {
  const types = modelTypes(model);
  const own = fieldBoundSchemas(types, collectionsUi, fieldTypes);
  const schemas = collectionFieldSchemas(types, collectionsUi, fieldTypes);
  const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, root, silentLogger);
  const findings: Finding[] = unread === undefined ? [] : [notChecked(unread)];
  try {
    for (const [collection, { whole, bySchema }] of Object.entries(htmlFieldsOf(types, fieldTypes, own))) {
      for (const field of [...whole, ...bySchema]) {
        const key = `${collection}.${field}`;
        const where: string[] = [];
        const removed = new Set<string>();
        const clean = (value: unknown): unknown => (bySchema.includes(field) ? validator.sanitize(key, value) : typeof value === "string" ? validator.sanitizeHtml(value) : value);
        for (const column of fieldColumns(model, collection, field)) {
          await eachStored(db, column, columnStorage(model, collection, field, fieldTypes), (id, value) => {
            const parts = removedMarkup(value, clean(value));
            if (parts.length === 0) return;
            where.push(located(id, column.locale));
            for (const part of parts) removed.add(part);
          });
        }
        if (where.length > 0) findings.push(finding(key, where, [...removed]));
      }
    }
  } finally {
    validator.close();
  }
  return findings;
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
