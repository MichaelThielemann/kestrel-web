import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pipelineDefiner } from "@michaelthielemann/kestrel/definePipeline";
import type { PresetStep } from "../module-registry";
import { REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { fieldTypeSchemas } from "../field-types";
import { fieldBoundSchemas, referenceAccept as referenceAcceptOf } from "../field-bounds";
import type { FieldTypes } from "../field-types";
import { MOUNTS_FIELD, RESERVED_PAGE_SEGMENTS } from "../mount-path";
import { buildPreset, throwSink } from "./checkPreset";
import { mountedCollections } from "./paths";
import { linkOverrideFields } from "./link-fields";
import { linkValueSchema } from "../block-schema";
import type { CollectionModel, Feature, Preset, PresetOptions } from "./checkPreset";
import { DEFAULT_COLLECTIONS, hasSlugValueSchema } from "./collections";
import { jsonFieldSchemas } from "./reference-schemas";
import { bodySchemaSource, ownBodySchemaPath } from "./hidden-blocks";

export type { CollectionModel } from "./collections";
export type { PresetEntry } from "./compose";
export { collectionVerbs, isRoutedCollection, MULTI_VERBS, SINGLE_VERBS } from "./capabilities";
export { MOUNTS_FIELD, PATH_PIPELINES, PATHS_MOVED_EVENT, mountedCollections, routedCollections } from "./paths";
export { routedPipelineNames } from "./delivery-names";
export type { CollectionVerb, MultiVerb, SingleVerb } from "./capabilities";
export type { Workflow } from "../app/types/kestrel";
export type { ContentModelField, ContentModelType, NavigationItem, NavigationLink, NavigationLinkType, UntranslatedPagesPolicy } from "../app/types/site-model";
export type { PresetStep } from "../module-registry";
export { presetModuleConfig } from "./config";
export { anonymousFieldGrants, fieldCutSteps } from "./field-grants";
export { presetAuthzPipelines } from "./authz-pipelines";
export { hiddenBlockFields } from "./hidden-blocks";
export { inboxTypes } from "./features/inbox";
export { bulkActions, bulkQueueConfig, presetBulkConfig, BULK_LANE } from "./bulk";
export type { BulkAction, BulkQueueConfig, BulkRoute, PresetBulkOptions } from "./bulk";
export { PRECONDITION_REQUIRED, requirePrecondition } from "./precondition";
export { liveWriteRule, resolveWorkflowDefinitions, transitionPipelineNames, workflowLiveValues, workflowPipelineNames } from "./workflow";
export type { WorkflowDefinitions, WorkflowEntry } from "./workflow";
export { workingCopiesOf } from "./features/workingCopies";
export type { GuardedWriteStep } from "./precondition";
export type { HiddenBlockOptions, HiddenBlockUi } from "./hidden-blocks";
export type { PresetAuthzPipelines } from "./authz-pipelines";
export { presetTransferConfig, settingsExportSteps, transferQueueConfig, withTransferRights, TRANSFER_LANE } from "./transfer";
export type { ExportRoute, PresetTransferConfig, PresetTransferOptions, TransferQueueConfig, TransferRoute } from "./transfer";
export type { FieldCutShape, FieldGrantModel, FieldGrants, PipelineChanges } from "./field-grants";
export { defineFieldTypes } from "../field-types";
export { defineCollectionData } from "../collection-data/index";
export type { CollectionData, CollectionDataOptions, CollectionDataSearch, DataField, DataFieldPath, DataItemOf } from "../collection-data/index";
export type { CustomFieldTypes, FieldTypeDefinition, FieldTypes, StorageFieldType } from "../field-types";
export type {
  ModuleEntry,
  PresetAudit,
  PresetBootstrap,
  PresetContentModel,
  PresetLlms,
  PresetSearch,
  PresetMediaPolicy,
  PresetMigrations,
  PresetModuleConfigOptions,
  PresetRateLimit,
  PresetReplication,
  PresetRobots,
  PresetPaths,
  PresetRevisions,
  PresetTrash,
  PresetRoles,
  PresetSession,
} from "./config";
export {
  checkPreset,
  delaysFor,
  featureOrder,
  lanesFor,
  RELAY_CANDIDATE_PIPELINES,
  relayPipelinesFor,
  reservedCollectionNames,
  staticPipelineNames,
} from "./checkPreset";
export type {
  CheckPresetResult,
  CronPipelineName,
  Feature,
  FeatureModule,
  Preset,
  PresetOptions,
  PresetPatch,
  PresetPipelineName,
  PresetProblem,
  QueueWiring,
  StaticPipelineName,
} from "./checkPreset";

export const definePipeline = pipelineDefiner<PresetStep>();

/**
 * Composes a preset, throwing at the first problem and keeping each warning for the server start, which logs it and
 * carries it as a boot warning — the same engine, messages and order as `checkPreset()`, which instead collects
 * every problem and warning it finds.
 */
export function definePreset<C extends Record<string, CollectionModel> = Record<string, CollectionModel>, S extends string = PresetStep>(
  options: PresetOptions<C, S>,
): Preset {
  return buildPreset(options, throwSink());
}

/**
 * The `exclude`, `overrides`, `dropGuards` and `unlimitedLogin` of `definePreset()`. Pass one object of this type to
 * both functions: `presetModuleConfig({ …, pipelines: changes })` and `definePreset({ …, ...changes })`.
 */
export type PresetPipelineChanges<C extends Record<string, CollectionModel> = Record<string, CollectionModel>, S extends string = PresetStep> = Pick<PresetOptions<C, S>, "exclude" | "overrides" | "dropGuards" | "unlimitedLogin">;

export function presetSchemas({
  features,
  collections,
  fieldTypes,
  collectionsUi,
}: {
  features: readonly Feature[];
  collections?: Record<string, CollectionModel>;
  fieldTypes?: FieldTypes;
  collectionsUi?: Record<string, unknown>;
}): Record<string, string | Record<string, unknown>> {
  const appRoot = process.env.KESTREL_APP_ROOT ?? process.cwd();
  const navigationConsumerPath = resolve(appRoot, "schemas/settings.navigation.json");
  const navigationDefaultPath = process.env.KESTREL_NAVIGATION_SCHEMA_DEFAULT ?? fileURLToPath(new URL("../schemas/settings.navigation.json", import.meta.url));
  const resolved = collections ?? DEFAULT_COLLECTIONS;
  const schemas: Record<string, string | Record<string, unknown>> = {
    "settings.navigation": existsSync(navigationConsumerPath) ? navigationConsumerPath : navigationDefaultPath,
  };
  for (const [name, model] of Object.entries(resolved)) {
    const source = bodySchemaSource(name, model);
    if (source === undefined) continue;
    schemas[`${name}.body`] = source === "blocks" ? (process.env.KESTREL_BLOCK_SCHEMA ?? resolve(appRoot, ".nuxt/kestrel/pages.body.json")) : ownBodySchemaPath(name);
  }
  for (const [name, model] of Object.entries(resolved)) {
    if (!hasSlugValueSchema(name, model)) continue;
    schemas[`${name}.slug`] = { type: ["string", "null"], not: { enum: [...RESERVED_PAGE_SEGMENTS] } };
  }
  const mounted = mountedCollections(resolved);
  if (mounted.length > 0) {
    schemas[`settings.${MOUNTS_FIELD}`] = {
      type: "object",
      properties: Object.fromEntries(mounted.map((name) => [name, { type: ["string", "null"], [REF_KEYWORD]: "pages" }])),
      additionalProperties: false,
    };
  }
  if (features.includes("redirects")) {
    schemas["redirects.rules"] = process.env.KESTREL_REDIRECTS_SCHEMA ?? fileURLToPath(new URL("../schemas/redirects.rules.json", import.meta.url));
  }
  for (const [name, fields] of Object.entries(linkOverrideFields(resolved, collectionsUi))) {
    for (const field of fields) schemas[`${name}.${field}`] ??= { anyOf: [linkValueSchema(), { type: "null" }] };
  }
  for (const [target, schema] of Object.entries(fieldTypeSchemas(resolved, fieldTypes ?? {}, collectionsUi))) schemas[target] = schema;
  for (const [target, schema] of Object.entries(fieldBoundSchemas(resolved, collectionsUi, fieldTypes))) schemas[target] ??= schema;
  return schemas;
}

/**
 * The `accept` of a `references-default` entry: the media types each `ref` field to the media target takes, keyed
 * `<collection>.<field>`, from the field's `collectionsUi` override (`options.accept`), `image/*` without one. A
 * field that accepts every file has no entry. `presetModuleConfig()` derives the list the same way; a hand-written
 * entry passes the options it gives `presetSchemas()`.
 */
export function referenceAccept({ collections, collectionsUi }: { collections?: Record<string, CollectionModel>; collectionsUi?: Record<string, unknown> }): Record<string, string[]> {
  return referenceAcceptOf(collections ?? DEFAULT_COLLECTIONS, collectionsUi);
}

/**
 * The `schemas` of a `references-default` entry: the entries of `schemas` whose key names a field stored as
 * `json`, the block schema of `pages.body` included, under the same keys and paths the validator gets them.
 * `schemas` defaults to `presetSchemas()` for the same options, so a hand-written list passes the options it
 * gives `presetSchemas()`. Without these schemas a file or page used only inside a content block is not
 * indexed and can be deleted; `presetModuleConfig()` derives them the same way.
 */
export function referenceSchemas({
  features,
  collections,
  fieldTypes,
  collectionsUi,
  schemas,
}: {
  features: readonly Feature[];
  collections?: Record<string, CollectionModel>;
  fieldTypes?: FieldTypes;
  collectionsUi?: Record<string, unknown>;
  schemas?: Record<string, string | Record<string, unknown>>;
}): Record<string, string | Record<string, unknown>> {
  const resolved = collections ?? DEFAULT_COLLECTIONS;
  const options = { ...(fieldTypes === undefined ? {} : { fieldTypes }), ...(collectionsUi === undefined ? {} : { collectionsUi }) };
  return jsonFieldSchemas(resolved, schemas ?? presetSchemas({ features, collections: resolved, ...options }), { ...options, where: "referenceSchemas" });
}
