import { existsSync } from "node:fs";
import { join } from "node:path";
import { createJiti } from "jiti";
import type { Persistence } from "@michaelthielemann/kestrel-contracts/persistence2";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import type { Finding } from "@michaelthielemann/kestrel-upgrade/plugin";
import { blockSchema } from "../block-schema";
import { timeOfDayProps } from "../block-time-props";
import { blockTimeMigrationId } from "../layer-migrations";
import { stampBlockFieldTypes, type FieldTypes } from "../field-types";
import type { SerializedBlock } from "../app/types/kestrel";
import { loadFieldTypes } from "../modules/consumer-entries/field-types-entry";
import { nuxtLayerRoots } from "./layerRoots";
import { collectBlockSfcs, extractBlocks } from "../modules/blocks/scan";
import { kestrelAliases } from "./aliases";
import { blockBodyColumns, checkStoredBodies, type BodyViolation } from "./blockBodies";
import { docsAnchor } from "./ruleHelpers";

const RULE = "data/block-body";
const SHOWN = 10;
/** Where a content migration takes `omit`, `renameProp` and `renameBlock` from. */
export const HELPERS = "@michaelthielemann/kestrel-migrations-default/helpers";
const DOCS = docsAnchor("the-generated-page-body-schema");
const LIMITS = { maxDepth: 32, maxNodes: 20_000 };

function finding(key: string, message: string, suggestion: string, path: string): Finding {
  return { id: `${RULE}:${key}`, rule: RULE, severity: "warning", tier: "data", where: { path }, message, suggestion, fix: { kind: "manual" }, docs: DOCS };
}

function notChecked(reason: string): Finding {
  return finding(
    "not-checked",
    `the stored page bodies were not checked against the block schema: ${reason}`,
    "fix the cause (app/blocks/*.vue or shared/field-types.ts) and run kestrel upgrade data again",
    "pages.body",
  );
}

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function listed(where: readonly string[]): string {
  return `${where.slice(0, SHOWN).join(", ")}${where.length > SHOWN ? `, and ${where.length - SHOWN} more` : ""}`;
}

function located(violation: BodyViolation): string {
  return violation.locale === null ? violation.id : `${violation.id} (${violation.locale})`;
}

function propPath(violation: BodyViolation): string | undefined {
  const match = /^\/props\/(.+)$/.exec(violation.at);
  return match === null || violation.type === undefined ? undefined : `${violation.type}:${match[1]!.split("/").filter((part) => !/^\d+$/.test(part)).join(".")}`;
}

function isStoredMilliseconds(violation: BodyViolation, timeProps: ReadonlySet<string>): boolean {
  const path = propPath(violation);
  return violation.kind === "other" && violation.stored !== undefined && path !== undefined && timeProps.has(path);
}

function groupKey(violation: BodyViolation, timeProps: ReadonlySet<string>): string {
  const field = `${violation.collection}.body`;
  if (isStoredMilliseconds(violation, timeProps)) return `${field}:time-of-day:${propPath(violation)}`;
  if (violation.kind === "unknown-type") return `${field}:unknown-type:${violation.type ?? ""}`;
  if (violation.kind === "unexpected-prop") return `${field}:unexpected-prop:${violation.type ?? ""}.${violation.prop ?? ""}`;
  return `${field}:mismatch:${violation.type ?? ""}${violation.at}:${violation.message}`;
}

function groupFinding(key: string, first: BodyViolation, where: readonly string[], timeProps: ReadonlySet<string>): Finding {
  const field = `${first.collection}.body`;
  const type = JSON.stringify(first.type ?? "");
  const documents = `${where.length} stored document(s)`;
  if (isStoredMilliseconds(first, timeProps)) {
    const prop = (propPath(first) ?? "").split(":")[1] ?? "";
    const migration = blockTimeMigrationId(first.collection);
    return {
      ...finding(
        key,
        `${documents} hold a number in the time prop "${prop}" of blocks of type ${type} in "${field}", the milliseconds of a date field with the removed precision "time", where a time of day as HH:mm is stored now: ${listed(where)}`,
        `no change needed: the migration ${migration} of this layer converts the numbers in the site time zone (public.kestrelTimeZone), \`kestrel update\` applies it to the copy of the database, or start once with KESTREL_MIGRATIONS=apply`,
        field,
      ),
      severity: "info",
      fix: { kind: "none" },
    };
  }
  if (first.kind === "unknown-type") {
    return finding(
      key,
      `${documents} hold blocks of type ${type} in "${field}", which no app/blocks/*.vue declares: ${listed(where)}`,
      `rename the type in a migration with renameBlock(document, ${type}, "<new type>") from ${HELPERS}, or bring the block back; until then the public site leaves these blocks out and the documents cannot be saved`,
      field,
    );
  }
  if (first.kind === "unexpected-prop") {
    const prop = JSON.stringify(first.prop ?? "");
    return finding(
      key,
      `${documents} keep the prop ${prop} on blocks of type ${type} in "${field}", which the block no longer declares: ${listed(where)}`,
      `move the value with renameProp(block, ${prop}, "<new prop>") or drop it with omit() from ${HELPERS} in a migration; saving the document in the admin drops it`,
      field,
    );
  }
  const inside = first.type === undefined ? "" : ` on blocks of type ${type}`;
  return finding(
    key,
    `${documents} do not match the block schema in "${field}"${inside} at ${first.at} (${first.message}): ${listed(where)}`,
    "open each document in the admin and correct the value; the server refuses to save the document until then",
    field,
  );
}

/** Groups violations into one `data/block-body` warning per field, kind, block type and prop or mismatch, naming the documents and locales. */
export function blockBodyViolationFindings(violations: readonly BodyViolation[], timeProps: ReadonlySet<string> = new Set()): Finding[] {
  const groups = new Map<string, { first: BodyViolation; where: string[] }>();
  for (const violation of violations) {
    const key = groupKey(violation, timeProps);
    const group = groups.get(key) ?? { first: violation, where: [] };
    const where = located(violation);
    if (!group.where.includes(where)) group.where.push(where);
    groups.set(key, group);
  }
  return [...groups].map(([key, { first, where }]) => groupFinding(key, first, where, timeProps));
}

/** The field types of `shared/field-types.ts` at `root`, loaded in place; empty without the file. */
export async function projectFieldTypes(root: string): Promise<FieldTypes> {
  const jiti = createJiti(join(root, "shared", "field-types.ts"), { alias: kestrelAliases(root, join(root, ".nuxt")), moduleCache: false, fsCache: false, interopDefault: true });
  return loadFieldTypes(root, (href) => jiti.import<unknown>(href));
}

/** The blocks of every Nuxt layer the project at `root` extends and its own `app/blocks/*.vue`, with the field types of `shared/field-types.ts` stamped on, the way the blocks module reads them at build time. */
export async function projectBlocks(root: string): Promise<{ blocks: SerializedBlock[]; fieldTypes: FieldTypes }> {
  const fieldTypes = await projectFieldTypes(root);
  return { blocks: stampBlockFieldTypes(extractBlocks(collectBlockSfcs(await nuxtLayerRoots(root)), undefined, undefined, undefined, undefined, undefined, () => undefined), fieldTypes), fieldTypes };
}

/** The page-body schema the project at `root` builds from the `app/blocks/*.vue` of every Nuxt layer it extends and its `shared/field-types.ts`, the way the blocks module does at build time; a `fieldLayout` gap, which `kestrel check` reports as `block-layout`, does not stop it, a Nuxt config that does not load does. */
export async function projectBlockSchema(root: string): Promise<Record<string, unknown>> {
  const { blocks, fieldTypes } = await projectBlocks(root);
  return blockSchema(blocks, fieldTypes);
}

/**
 * The `data/block-body` warnings for a project's stored content: the body of `pages` and of every mounted collection
 * without its own `schemas/<name>.body.json`, in every locale, validated against the block schema built from the
 * project's own blocks. When the schema cannot
 * be built or the check fails, a single `not-checked` warning names the reason; this never throws.
 */
export async function blockBodyFindings(db: Persistence, root: string, model: unknown): Promise<Finding[]> {
  let validator: Awaited<ReturnType<typeof createValidator>>;
  let timeProps: Set<string>;
  try {
    const schema = await projectBlockSchema(root);
    timeProps = timeOfDayProps(schema);
    validator = await createValidator({ schemas: { "pages.body": schema }, ...LIMITS }, root, silentLogger);
  } catch (err) {
    return [notChecked(reasonOf(err))];
  }
  try {
    const columns = blockBodyColumns(model, (collection) => existsSync(join(root, "schemas", `${collection}.body.json`)));
    const { violations } = await checkStoredBodies(db, columns, (_collection, body) => validator.check("pages.body", body), { ensure: true });
    return blockBodyViolationFindings(violations, timeProps);
  } catch (err) {
    return [notChecked(reasonOf(err))];
  } finally {
    validator.close();
  }
}
