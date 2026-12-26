import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HIDDEN_BLOCK_KEY, OMIT_HIDDEN_BLOCKS_STEP, hiddenBlockArgument } from "@michaelthielemann/kestrel-contracts/helpers/blocks";
import { isAtomicGroup } from "@michaelthielemann/kestrel/definePipeline";
import { bodySchemaSourceOf, storesJson, type BodySchemaSource } from "../body-schema";
import type { PresetStep } from "../module-registry";
import type { WorkflowUi } from "../collections-ui/workflow";
import { BODY_FIELD } from "../collections-ui/serialize";
import { collectionVerbs, isRoutedCollection } from "./capabilities";
import { isGenericCollection } from "./collections";
import type { CollectionModel } from "./collections";
import type { PresetEntry } from "./compose";
import { routedPipelineNames } from "./delivery-names";

function appRoot(): string {
  return process.env.KESTREL_APP_ROOT ?? process.cwd();
}

/** The path of a collection's own body schema, `schemas/<name>.body.json` below the app root. */
export function ownBodySchemaPath(name: string): string {
  return resolve(appRoot(), `schemas/${name}.body.json`);
}

/** The path of the block schema the layer generates from the project's blocks: `KESTREL_BLOCK_SCHEMA`, else the file of the default build directory below the app root. */
export function blockSchemaPath(): string {
  return process.env.KESTREL_BLOCK_SCHEMA ?? resolve(appRoot(), ".nuxt/kestrel/pages.body.json");
}

/**
 * The schema `presetSchemas()` validates the `body` of a collection with, by its `collectionsUi` entry: the generated
 * block schema for `pages`, and for a mounted collection and a single one with `editor: "blocks"` without
 * `schemas/<name>.body.json`, the project's own file otherwise. `undefined` for a collection without `body` and for a
 * single one without the block editor.
 */
export function bodySchemaSource(name: string, model: CollectionModel, ui: unknown): BodySchemaSource | undefined {
  return bodySchemaSourceOf(name, model, ui, (collection) => existsSync(ownBodySchemaPath(collection)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The parts of a `collectionsUi` entry the hidden-block derivations read. */
export type HiddenBlockUi = WorkflowUi & { editor?: string; hiddenBlocks?: boolean };

/** The options every hidden-block derivation takes: the content model and the `collectionsUi` of `definePreset()`. */
export interface HiddenBlockOptions {
  collections: Readonly<Record<string, CollectionModel>>;
  collectionsUi?: Readonly<Record<string, HiddenBlockUi>> | undefined;
}

/** Whether a multi collection validates its `body` against a schema of its own and its `collectionsUi` entry does not set `hiddenBlocks: true`. */
export function ownSchemaWithoutOptIn(name: string, model: CollectionModel, collectionsUi: HiddenBlockOptions["collectionsUi"]): boolean {
  return isGenericCollection(name) && model.kind === "multi" && storesJson(model.fields[BODY_FIELD]) && bodySchemaSource(name, model, collectionsUi?.[name]) === "own" && collectionsUi?.[name]?.hiddenBlocks !== true;
}

/**
 * The fields per collection that hold a block tree whose nodes may carry `hidden: true`, which every public read leaves
 * out: `body` of each multi collection validated against the generated block schema (`pages`, and a mounted collection
 * without `schemas/<name>.body.json`), of a multi collection with its own body schema whose `collectionsUi` entry sets
 * `hiddenBlocks: true`, and of a single collection edited with `editor: "blocks"`.
 *
 * `presetModuleConfig()` gives each delivered type its fields as delivery-static's `types.<type>.omitHiddenBlocks`, and
 * `definePreset()` puts `site.omitHiddenBlocks` into the public reads of each collection named here. A hand-written module
 * list takes the same fields for delivery-static and as `blockFields` of a transfer-default content export route.
 */
export function hiddenBlockFields({ collections, collectionsUi }: HiddenBlockOptions): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name) || !storesJson(model.fields[BODY_FIELD])) continue;
    const ui = collectionsUi?.[name];
    const source = bodySchemaSource(name, model, ui);
    if (source === "blocks" || (source === "own" && (model.kind === "single" || ui?.hiddenBlocks === true))) result[name] = [BODY_FIELD];
  }
  return result;
}

/** The `site.omitHiddenBlocks` step that leaves the hidden blocks of `fields` out of a read of `collection`. */
export function omitHiddenBlocksStep(collection: string, fields: readonly string[]): PresetStep {
  return `${OMIT_HIDDEN_BLOCKS_STEP}:${collection}?field=${fields.join(",")}`;
}

/** The pipelines that read one collection for visitors and those an editor loads it from, by name. */
export interface BlockReads {
  /** The reads that must leave hidden blocks out. */
  public: string[];
  /** The reads the editor loads from and saves back, which must keep them. */
  editor: string[];
  /** The read the editor form loads one document from. */
  load: string | undefined;
}

/**
 * The public and editor reads of a collection as the preset names them. A multi collection is read for visitors by its
 * list and read pipelines and, when routed, by its resolve pipeline; the editor loads it from `listAll`, `readAny` and the
 * revision reads. A single collection with a workflow is read for visitors by `get` and loaded by the editor from `getAny`;
 * one without a workflow has only `get`, which the editor saves from, so it has no public read of its own.
 */
export function blockReads(name: string, model: CollectionModel, collectionsUi?: HiddenBlockOptions["collectionsUi"]): BlockReads {
  const verbs = collectionVerbs(name, model, collectionsUi?.[name]);
  const named = (...names: (string | undefined)[]): string[] => names.filter((entry): entry is string => entry !== undefined);
  if (model.kind === "single") return verbs.getAny === undefined ? { public: [], editor: named(verbs.get), load: verbs.get } : { public: named(verbs.get), editor: named(verbs.getAny), load: verbs.getAny };
  const resolve = isRoutedCollection(name, model) ? routedPipelineNames(name).resolve : undefined;
  return { public: named(verbs.list, verbs.read, resolve), editor: named(verbs.listAll, verbs.readAny, verbs.revisions, verbs.revision), load: verbs.readAny };
}

/** Whether `steps` run `site.omitHiddenBlocks` for `collection` on every field in `fields`; with `fields` empty, on any field. */
export function omitsHiddenBlocks(steps: readonly string[], collection: string, fields: readonly string[]): boolean {
  const covered = new Set<string>();
  let any = false;
  for (const step of steps) {
    if (!step.startsWith(`${OMIT_HIDDEN_BLOCKS_STEP}:`)) continue;
    const argument = hiddenBlockArgument(step.slice(OMIT_HIDDEN_BLOCKS_STEP.length + 1));
    if (!argument.ok || argument.type !== collection) continue;
    any = true;
    for (const field of argument.fields) covered.add(field);
  }
  return fields.length === 0 ? any : fields.every((field) => covered.has(field));
}

const READ_PREFIXES = ["content.list:", "content.get:", "site.resolve:"];

function readsCollection(entry: PresetEntry, collection: string): boolean {
  if (isAtomicGroup(entry)) return false;
  return READ_PREFIXES.some((prefix) => entry === `${prefix}${collection}` || entry.startsWith(`${prefix}${collection}?`));
}

/**
 * `pipelines` with `site.omitHiddenBlocks` placed right after the read step of every public read of a collection
 * `hiddenBlockFields()` names: before `site.attachPaths`, `site.resolveLinks` and the field cut.
 */
export function withHiddenBlocksOmitted(pipelines: Record<string, PresetEntry[]>, options: HiddenBlockOptions): Record<string, PresetEntry[]> {
  const result = { ...pipelines };
  for (const [name, fields] of Object.entries(hiddenBlockFields(options))) {
    const model = options.collections[name];
    if (model === undefined) continue;
    for (const pipeline of blockReads(name, model, options.collectionsUi).public) {
      const entries = result[pipeline];
      if (entries === undefined) continue;
      const index = entries.findIndex((entry) => readsCollection(entry, name));
      if (index === -1) continue;
      result[pipeline] = [...entries.slice(0, index + 1), omitHiddenBlocksStep(name, fields), ...entries.slice(index + 1)];
    }
  }
  return result;
}

/** How one collection whose blocks can be hidden stands in a set of composed or booted pipelines. */
export interface HiddenBlockVerdict {
  fields: string[];
  /** The public reads that deliver hidden blocks: they exist and run no `site.omitHiddenBlocks` for every field. */
  delivering: string[];
  /** The editor reads that lose hidden blocks: they exist and run `site.omitHiddenBlocks` for the collection. */
  losing: string[];
  /** A single collection without a workflow, whose one read is both public and the editor's. */
  sharedRead: boolean;
  /** The read the editor loads a document from (`getAny<Name>` of a single, `readAny<Name>` of a multi collection) is not booted. */
  editorReadMissing: boolean;
  /** The public reads that leave hidden blocks out: an editor who cannot run the editor read must not edit from them. */
  omitting: string[];
  /** Whether an editor may hide a block here: none of `delivering`, `losing`, `sharedRead` and `editorReadMissing` holds. */
  hideable: boolean;
}

/**
 * Per collection `hiddenBlockFields()` names, whether an editor may hide its blocks in `pipelines` (name to flat step
 * specs, as composed or as the booted manifest lists them): the schema accepts the key, every public read that exists
 * leaves hidden blocks out, and no read the editor loads from does. A single collection without a workflow is never
 * hideable, since its public read is the one the editor saves from.
 */
export function hiddenBlockVerdicts(pipelines: Readonly<Record<string, readonly string[]>>, options: HiddenBlockOptions): Record<string, HiddenBlockVerdict> {
  const result: Record<string, HiddenBlockVerdict> = {};
  for (const [name, fields] of Object.entries(hiddenBlockFields(options))) {
    const model = options.collections[name];
    if (model === undefined) continue;
    const reads = blockReads(name, model, options.collectionsUi);
    const delivering = reads.public.filter((pipeline) => pipelines[pipeline] !== undefined && !omitsHiddenBlocks(pipelines[pipeline] ?? [], name, fields));
    const losing = reads.editor.filter((pipeline) => omitsHiddenBlocks(pipelines[pipeline] ?? [], name, []));
    const sharedRead = model.kind === "single" && reads.public.length === 0;
    const editorReadMissing = reads.load === undefined || pipelines[reads.load] === undefined;
    const omitting = reads.public.filter((pipeline) => omitsHiddenBlocks(pipelines[pipeline] ?? [], name, []));
    const hideable = delivering.length === 0 && losing.length === 0 && !sharedRead && !editorReadMissing;
    result[name] = { fields, delivering, losing, sharedRead, editorReadMissing, omitting, hideable };
  }
  return result;
}

function declaresHiddenKey(schema: unknown): boolean {
  if (Array.isArray(schema)) return schema.some(declaresHiddenKey);
  if (!isRecord(schema)) return false;
  const properties = schema.properties;
  if (isRecord(properties) && Object.hasOwn(properties, HIDDEN_BLOCK_KEY)) return true;
  return Object.values(schema).some(declaresHiddenKey);
}

/**
 * Whether a body schema as validate-jsonschema gets it (an inline schema or the path of a JSON file) declares the node
 * key `hidden` anywhere; `undefined` when a file cannot be read or parsed.
 */
export function bodySchemaDeclaresHidden(schema: unknown): boolean | undefined {
  if (typeof schema !== "string") return declaresHiddenKey(schema);
  try {
    const parsed: unknown = JSON.parse(readFileSync(schema, "utf-8"));
    return declaresHiddenKey(parsed);
  } catch {
    return undefined;
  }
}

/** One finding of `hiddenBlockFindings()`, in the shape `checkPreset()` reports. */
export interface HiddenBlockFinding {
  code: string;
  pipeline?: string;
  message: string;
  hint?: string;
}

/** What `hiddenBlockFindings()` found, by how `checkPreset()` reports it. */
export interface HiddenBlockFindings {
  problems: HiddenBlockFinding[];
  warnings: (HiddenBlockFinding & { hint: string })[];
  notes: HiddenBlockFinding[];
}

const DELIVERY_STATIC_MODULE = "@michaelthielemann/kestrel-delivery-static";

function quoted(names: readonly string[]): string {
  return names.map((name) => `"${name}"`).join(", ");
}

function deliveryTypesOf(config: unknown): Record<string, unknown> | undefined {
  if (!isRecord(config)) return undefined;
  const types = config.types;
  return isRecord(types) ? types : undefined;
}

function deliveryOmits(entry: unknown): string[] {
  const fields = isRecord(entry) ? entry.omitHiddenBlocks : undefined;
  return Array.isArray(fields) ? fields.filter((field): field is string => typeof field === "string") : [];
}

/**
 * The hidden-block findings for composed `pipelines` (name to flat step specs, after overrides and excludes) and the
 * effective configs of delivery-static and validate-jsonschema: a public read that delivers hidden blocks and a
 * delivery-static type that renders them (warnings), an editor read that would drop them on save (a problem), an opted-in
 * own body schema without a `hidden` property (a warning), and the block collections whose editors cannot hide blocks by
 * design (notes).
 */
export function hiddenBlockFindings(
  pipelines: Readonly<Record<string, readonly string[]>>,
  options: HiddenBlockOptions & { deliveryConfig?: unknown; bodySchemas?: Readonly<Record<string, unknown>> | undefined },
): HiddenBlockFindings {
  const findings: HiddenBlockFindings = { problems: [], warnings: [], notes: [] };
  const verdicts = hiddenBlockVerdicts(pipelines, options);
  for (const [name, verdict] of Object.entries(verdicts)) {
    const step = omitHiddenBlocksStep(name, verdict.fields);
    for (const pipeline of verdict.delivering) {
      findings.warnings.push({
        code: "preset/hidden-blocks-delivered",
        pipeline,
        message: `preset: pipeline "${pipeline}" reads collection "${name}" without "${step}", so it delivers the blocks editors hid; a later major release refuses the pipeline`,
        hint: `run "${step}" right after the read step, before site.resolveLinks and authz.fields`,
      });
    }
    for (const pipeline of verdict.losing) {
      findings.problems.push({
        code: "preset/hidden-blocks-editor-read",
        pipeline,
        message: `preset: pipeline "${pipeline}" is a read the editor loads collection "${name}" from, and it runs "${OMIT_HIDDEN_BLOCKS_STEP}" – saving the document would delete every hidden block; remove the step from this pipeline`,
      });
    }
    const model = options.collections[name];
    if (model?.kind === "single" && verdict.editorReadMissing && verdict.omitting.length > 0) {
      const load = blockReads(name, model, options.collectionsUi).load ?? "getAny";
      findings.warnings.push({
        code: "preset/hidden-blocks-view-only",
        message: `preset: collection "${name}" runs without pipeline "${load}", so the editor could only load it from ${quoted(verdict.omitting)}, which leaves hidden blocks out: the admin opens it view only for everyone, admins included`,
        hint: `keep "${load}" in the preset`,
      });
    }
    if (verdict.sharedRead) {
      findings.notes.push({
        code: "preset/hidden-blocks-shared-read",
        message: `preset: collection "${name}" has no workflow, so its public read is also the one the editor saves from – it carries no "${OMIT_HIDDEN_BLOCKS_STEP}" step and its editors cannot hide blocks; the site still skips blocks marked hidden`,
      });
    }
  }
  for (const [name, model] of Object.entries(options.collections)) {
    if (!ownSchemaWithoutOptIn(name, model, options.collectionsUi)) continue;
    findings.notes.push({
      code: "preset/hidden-blocks-own-schema",
      message: `preset: collection "${name}" validates its body against its own schema, so its editors cannot hide blocks – add "${HIDDEN_BLOCK_KEY}": { "const": true } to the node schema and set hiddenBlocks: true in its collectionsUi entry`,
    });
  }
  const fields = hiddenBlockFields(options);
  for (const [name, own] of Object.entries(fields)) {
    if (options.collections[name] === undefined || bodySchemaSource(name, options.collections[name], options.collectionsUi?.[name]) !== "own") continue;
    const schema = options.bodySchemas?.[`${name}.${BODY_FIELD}`];
    if (schema === undefined || bodySchemaDeclaresHidden(schema) !== false) continue;
    findings.warnings.push({
      code: "preset/hidden-blocks-schema",
      message: `preset: the editors of collection "${name}" can hide blocks, but its body schema declares no "${HIDDEN_BLOCK_KEY}" property, so saving a hidden block is refused`,
      hint: `add "${HIDDEN_BLOCK_KEY}": { "const": true } next to "type" in each node of ${quoted(own.map((field) => `${name}.${field}`))}`,
    });
  }
  const delivered = deliveryTypesOf(options.deliveryConfig);
  for (const [name, own] of Object.entries(fields)) {
    if (delivered === undefined || !Object.hasOwn(delivered, name)) continue;
    const missing = own.filter((field) => !deliveryOmits(delivered[name]).includes(field));
    if (missing.length === 0) continue;
    findings.warnings.push({
      code: "preset/hidden-blocks-static",
      message: `preset: module "${DELIVERY_STATIC_MODULE}" renders type "${name}" without omitHiddenBlocks for ${quoted(missing)}, so its renderer gets the blocks editors hid`,
      hint: `set types.${name}.omitHiddenBlocks from hiddenBlockFields(), or build the entry with presetModuleConfig()`,
    });
  }
  return findings;
}
