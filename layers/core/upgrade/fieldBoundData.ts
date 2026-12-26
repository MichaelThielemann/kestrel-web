import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { FIELD_STORAGE } from "@michaelthielemann/kestrel-content-default/impl";
import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { fieldBoundSchemas } from "../field-bounds";
import { storageTypeOf } from "../field-types";
import { HELPERS } from "./blockBodyData";
import { docsAnchor } from "./ruleHelpers";
import { fieldColumns, groupedFindings, listed, located, modelTypes, storedValues } from "./storedColumns";
import { referenceSources } from "./storedReferences";

const RULE = "data/field-bounds";

type Problem = { path: string; message: string };

interface Hit {
  total: number;
  where: string[];
  reasons: Set<string>;
}

const NULL_BRANCH = "must be null";
const UNDECLARED_MEMBER = /^unexpected property /;
const REFUSED = "the server refuses a save, an import and the restore of a version that carry";

function suggestionFor(reasons: readonly string[]): string {
  const undeclared = `rename the member in the stored rows, or drop it with omit() from ${HELPERS}, in a migration before the update; the admin keeps it, and ${REFUSED} such a row, naming the field`;
  const value = `correct the value of each document in the admin or in a migration before the update; ${REFUSED} the value, naming the field`;
  const inRows = reasons.filter((reason) => UNDECLARED_MEMBER.test(reason)).length;
  if (inRows === 0) return value;
  return inRows === reasons.length ? undeclared : `${value}. For a member no field declares: ${undeclared}`;
}

function rowField(path: string): string {
  return path.split("/").filter((part) => part !== "" && !/^\d+$/.test(part)).join(".");
}

function reasonsByField(problems: readonly Problem[]): Map<string, Set<string>> {
  const reasons = new Map<string, Set<string>>();
  for (const { path, message } of problems) {
    if (message === NULL_BRANCH) continue;
    const inside = rowField(path);
    reasons.set(inside, (reasons.get(inside) ?? new Set()).add(message.replace(/,null$/, "")));
  }
  return reasons;
}

/**
 * The `data/field-bounds` warnings for a project's stored collection fields: every value the server refuses in a save,
 * because it breaks a bound its field declares in `collectionsUi`, is a fraction in a field that takes whole numbers,
 * or sits in a row that does not fit the fields of its repeater, in every locale. One warning per collection field and
 * per row field, naming what is broken and the documents and locales. A `not-checked` warning names the reason when the
 * schemas cannot be built, or when the declared field types cannot be read and a row may hold one. Bounds inside page
 * bodies are the `data/block-body` rule's.
 */
export async function fieldBoundFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown> | undefined): Promise<Finding[]> {
  const { fieldTypes, unread } = await referenceSources(root);
  let schemas: Record<string, Record<string, unknown>>;
  let validator: Awaited<ReturnType<typeof createValidator>>;
  try {
    schemas = fieldBoundSchemas(modelTypes(model), collectionsUi, fieldTypes);
    if (Object.keys(schemas).length === 0) return [];
    validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, root, silentLogger);
  } catch (err) {
    return [notChecked("the stored collection fields were not checked against what they declare", err instanceof Error ? err.message : String(err))];
  }
  try {
    const findings = await scanFieldBounds(db, model, Object.keys(schemas), (key, value) => {
      const result = validator.check(key, value);
      return result.ok ? [] : result.problems;
    });
    return unread === undefined ? findings : [...findings, notChecked("the fields of a declared type in stored rows were not checked", unread)];
  } finally {
    validator.close();
  }
}

async function scanFieldBounds(db: Persistence, model: unknown, keys: readonly string[], problemsOf: (key: string, value: unknown) => readonly Problem[]): Promise<Finding[]> {
  const hits = new Map<string, Hit>();
  const types = modelTypes(model);
  for (const key of keys) {
    const [collection = "", field = ""] = key.split(".");
    const raw = types[collection]?.fields[field];
    const stored = storageTypeOf(raw, {});
    const type = Object.entries(FIELD_STORAGE).find(([name]) => name === stored)?.[1];
    if (type === undefined) continue;
    for (const column of fieldColumns(model, collection, field)) {
      for await (const { id, value } of storedValues(db, column, type)) {
        if (value === null || value === undefined) continue;
        for (const [inside, reasons] of reasonsByField(problemsOf(key, value))) {
          const at = inside === "" ? key : `${key} (${inside})`;
          const hit = hits.get(at) ?? { total: 0, where: [], reasons: new Set<string>() };
          hit.total += 1;
          hit.where.push(located(id, column.locale));
          for (const reason of reasons) hit.reasons.add(reason);
          hits.set(at, hit);
        }
      }
    }
  }
  return groupedFindings(hits, (key, total, where) => ({
    id: `${RULE}:${key}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: key.split(" (")[0] ?? key },
    message: `${total} stored value(s) in "${key}" are outside what the field declares (${[...(hits.get(key)?.reasons ?? [])].join("; ")}): ${listed(where)}`,
    suggestion: suggestionFor([...(hits.get(key)?.reasons ?? [])]),
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  }));
}

function notChecked(left: string, reason: string): Finding {
  return {
    id: `${RULE}:not-checked`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: "shared/collections-ui.ts" },
    message: `${left}: ${reason}`,
    suggestion: "fix the cause (shared/collections-ui.ts, shared/field-types.ts or app/blocks/*.vue) and run kestrel upgrade data again",
    fix: { kind: "manual" },
    docs: docsAnchor("field-bounds-and-media-types"),
  };
}
