import { existsSync } from "node:fs";
import { join } from "node:path";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { FieldDefinition, FieldType } from "@michaelthielemann/kestrel-contracts/content";
import { contentFieldDefinition } from "@michaelthielemann/kestrel-contracts/helpers/content-schema";
import { localizedColumn } from "@michaelthielemann/kestrel-contracts/helpers/content-locale";
import { incompleteIn, type JudgedDocument, type LocaleGaps } from "@michaelthielemann/kestrel-contracts/helpers/completeness";
import { FIELD_STORAGE } from "@michaelthielemann/kestrel-content-default/impl";
import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { blockSchema } from "../block-schema";
import { resolveWorkflow, type WorkflowUi } from "../collections-ui/workflow";
import { fieldBoundSchemas } from "../field-bounds";
import { fieldTypeSchemas, type FieldTypesModel } from "../field-types";
import { projectBlocks } from "./blockBodyData";
import { docsAnchor } from "./ruleHelpers";
import { isRecord, modelTypes } from "./storedColumns";

const RULE = "data/required-gaps";
const PAGE = 500;
const SHOWN = 10;
const LIMITS = { maxDepth: 32, maxNodes: 20_000 };

interface Languages {
  locales: string[];
  defaultLocale: string | undefined;
}

function languagesOf(model: unknown): Languages {
  const locales = isRecord(model) && Array.isArray(model.locales) ? model.locales.filter((l): l is string => typeof l === "string") : [];
  return { locales, defaultLocale: isRecord(model) && typeof model.defaultLocale === "string" ? model.defaultLocale : undefined };
}

function isMounted(model: unknown, collection: string): boolean {
  const type = isRecord(model) && isRecord(model.types) ? model.types[collection] : undefined;
  return isRecord(type) && type.mount === true;
}

function definitionsOf(fields: FieldTypesModel["fields"]) {
  const declared = boundaryCast<Record<string, FieldType | FieldDefinition>>(fields, "host");
  return { declared, definitions: Object.entries(declared).map(([name, raw]) => [name, contentFieldDefinition(raw)] as const) };
}

async function schemasFor(root: string, declared: unknown, types: Record<string, FieldTypesModel>, collectionsUi: Record<string, unknown>): Promise<Record<string, string | Record<string, unknown>>> {
  const { blocks, fieldTypes } = await projectBlocks(root);
  const schemas: Record<string, string | Record<string, unknown>> = {};
  for (const [name, model] of Object.entries(types)) {
    if (model.kind !== "multi" || model.fields.body === undefined) continue;
    const own = join(root, "schemas", `${name}.body.json`);
    if (name === "pages" || (isMounted(declared, name) && !existsSync(own))) schemas[`${name}.body`] = blockSchema(blocks, fieldTypes);
    else if (existsSync(own)) schemas[`${name}.body`] = own;
  }
  Object.assign(schemas, fieldTypeSchemas(types, fieldTypes, collectionsUi));
  for (const [target, schema] of Object.entries(fieldBoundSchemas(types, collectionsUi))) schemas[target] ??= schema;
  return schemas;
}

function placeOf(document: Record<string, unknown>, pointer: string): string {
  const parts = pointer.slice(1).split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  const names: string[] = [];
  let value: unknown = document;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index] ?? "";
    const last = index === parts.length - 1;
    if (Array.isArray(value)) {
      const item: unknown = value[Number(part)];
      names.push(isRecord(item) && typeof item.type === "string" ? item.type : `row ${Number(part) + 1}`);
      value = item;
      continue;
    }
    const next: unknown = isRecord(value) ? value[part] : undefined;
    if (part === "slots") index += 1;
    else if (part !== "props" && (last || !Array.isArray(next))) names.push(part);
    else if (part !== "props" && index === 0 && Array.isArray(next) && !next.some((item: unknown) => isRecord(item) && typeof item.type === "string")) names.push(part);
    value = part === "slots" && isRecord(next) ? next[parts[index] ?? ""] : next;
  }
  return names.join(" › ");
}

interface Entry {
  where: string;
}

function documentsOf(row: Record<string, unknown>, fields: FieldTypesModel["fields"], languages: Languages, state: { field: string; live: string } | undefined): JudgedDocument[] {
  const { definitions } = definitionsOf(fields);
  const localized = definitions.filter(([, def]) => def.localized === true).map(([name]) => name);
  const statePerLocale = state !== undefined && localized.includes(state.field);
  const column = (name: string, locale: string | undefined): string => (localized.includes(name) && locale !== undefined ? localizedColumn(name, locale) : name);
  const required = definitions.filter(([, def]) => def.localized === true && def.required === true).map(([name]) => name);
  const decisive = required.length > 0 ? required : localized;
  const candidates = localized.length === 0 || languages.locales.length === 0 ? [undefined] : languages.locales;
  return candidates.flatMap((locale) => {
    const live = state === undefined || row[column(state.field, locale)] === state.live;
    const inUse = locale === undefined || statePerLocale || locale === languages.defaultLocale || (decisive.length > 0 && decisive.every((name) => (row[column(name, locale)] ?? null) !== null));
    if (!live || !inUse) return [];
    const document = Object.fromEntries(definitions.map(([name]) => [name, row[column(name, locale)] ?? null]));
    return [{ ...(locale === undefined ? {} : { locale }), document }];
  });
}

function titleOf(row: Record<string, unknown>, locale: string | undefined): string | undefined {
  for (const name of ["title", "name"]) {
    const value = row[locale === undefined ? name : localizedColumn(name, locale)] ?? row[name];
    if (typeof value === "string" && value !== "") return value;
  }
  return undefined;
}

async function liveGaps(db: Persistence, collection: string, type: FieldTypesModel, languages: Languages, ui: WorkflowUi | undefined, completeness: Parameters<typeof incompleteIn>[0]["completeness"]): Promise<Entry[]> {
  const { declared, definitions } = definitionsOf(type.fields);
  const columns = Object.fromEntries(definitions.flatMap(([name, def]) => (def.localized === true && languages.locales.length > 0 ? languages.locales.map((locale) => [localizedColumn(name, locale), FIELD_STORAGE[def.type]]) : [[name, FIELD_STORAGE[def.type]]])));
  const ensured = await db.ensureCollection(collection, columns);
  if (!ensured.ok) throw new Error(ensured.error.message);
  const workflow = resolveWorkflow(collection, type, ui);
  const entries: Entry[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await db.findMany(collection, {}, { sort: { id: "asc" }, limit: PAGE, offset });
    if (!page.ok) throw new Error(page.error.message);
    for (const row of page.value.items) {
      const documents = documentsOf(row, type.fields, languages, workflow);
      const found = incompleteIn({ type: collection, fields: declared, ...(completeness === undefined ? {} : { completeness }) }, documents);
      if (found === null) continue;
      const places = found.gaps.map((gaps: LocaleGaps) => {
        const document = documents.find((candidate) => candidate.locale === gaps.locale)?.document ?? {};
        const title = titleOf(row, gaps.locale);
        return `${title === undefined ? "" : `"${title}" `}(${[row.id, ...(gaps.locale === undefined ? [] : [gaps.locale])].join(", ")}): ${gaps.paths.map((path) => placeOf(document, path)).join(", ")}`;
      });
      entries.push({ where: places.join("; ") });
    }
    if (page.value.items.length < PAGE) return entries;
  }
}

function finding(collection: string, message: string, suggestion: string): Finding {
  return {
    id: `${RULE}:${collection}`,
    rule: RULE,
    severity: "warning",
    tier: "data",
    where: { path: collection },
    message,
    suggestion,
    fix: { kind: "manual" },
    docs: docsAnchor("required-fields-of-live-content"),
  };
}

/**
 * The `data/required-gaps` warnings for a project's stored content: every live entry with an empty required field, its
 * own or one inside a block or repeater row, which the server refuses to save live. Reads rows and writes none; one
 * warning per collection. When the check cannot run, a single `not-checked` warning names the reason.
 */
export async function requiredGapFindings(db: Persistence, root: string, model: unknown, collectionsUi: Record<string, unknown>): Promise<Finding[]> {
  try {
    const types = modelTypes(model);
    const validator = await createValidator({ schemas: await schemasFor(root, model, types, collectionsUi), ...LIMITS }, root, silentLogger);
    try {
      const findings: Finding[] = [];
      const languages = languagesOf(model);
      for (const [collection, type] of Object.entries(types)) {
        const entries = await liveGaps(db, collection, type, languages, boundaryCast<WorkflowUi | undefined>(collectionsUi[collection], "host"), validator);
        if (entries.length === 0) continue;
        const rest = entries.length > SHOWN ? `; and ${entries.length - SHOWN} more` : "";
        findings.push(finding(
          collection,
          `${entries.length} live ${entries.length === 1 ? "entry" : "entries"} in "${collection}" ${entries.length === 1 ? "has" : "have"} empty required fields: ${entries.slice(0, SHOWN).map((entry) => entry.where).join("; ")}${rest}`,
          "open each entry in the admin and fill the fields, remove the row or hide the block; the public site keeps showing it, and the next save that leaves it live is refused until then",
        ));
      }
      return findings;
    } finally {
      validator.close();
    }
  } catch (err) {
    return [finding("not-checked", `required fields of live content not checked: ${err instanceof Error ? err.message : String(err)}`, "resolve the cause, then run the check again")];
  }
}
