import { resolve } from "node:path";
import { boot, defineConfig, effectiveModuleConfig, type Kestrel, type Logger, type ModuleDefinition } from "@michaelthielemann/kestrel";
import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import type { PipelineDefinition } from "@michaelthielemann/kestrel/definePipeline";
import insights from "@michaelthielemann/kestrel-insights";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { presetModules } from "#kestrel/modules";
import { isCheckedBody } from "../../body-schema";
import type { FieldTypes } from "../../field-types";
import { definePreset, presetModuleConfig, type ContentModelType, type Feature, type ModuleEntry, type WorkflowEntry } from "#kestrel/pipelines";
import type { CollectionUi, SerializedFieldOverride } from "../../collections-ui";
import { layerBootInput } from "../utils/boot-input";

export const ADMIN_PASSWORD = "change-me";
export const ADMIN_PASSWORD_HASH = "scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98";

export interface BootedPreset {
  kestrel: Kestrel;
  /** The features the preset was composed with. */
  features: readonly Feature[];
  /** Signs in and answers the bearer headers of the new session. */
  login(username: string, password: string, code?: string): Promise<Record<string, string>>;
  /** Runs the pipeline behind `trigger` ("METHOD /path") with the given input. */
  call(pipeline: string, trigger: string, input?: { headers?: Record<string, string>; body?: Record<string, unknown>; query?: Record<string, unknown>; params?: Record<string, string>; ip?: string; files?: { field: string; filename: string; contentType: string; data: Uint8Array }[] }): ReturnType<Kestrel["run"]>;
}

export interface BootOptions {
  /** Features on top of the playground's own. */
  features?: readonly Feature[];
  /** Features of the playground to leave out. */
  without?: readonly Feature[];
  mfa?: { secretKey: string; enforce?: "all" | "none" };
  session?: { identifier?: "username" | "email"; idleTimeoutSeconds?: number };
  buildAssetsPath?: string;
  /** Turns the `migrations` feature on with these content migrations. */
  migrations?: { migrations: unknown[]; mode?: "apply" | "check" | "off" };
  migrateOnRestore?: boolean;
  /** Fields of the playground's `pages` to add or replace. */
  pageFields?: ContentModelType<string>["fields"];
  /** Entries of `fieldOverrides` of `pages` in the collection UI, next to the playground's own. */
  pageOverrides?: Readonly<Record<string, SerializedFieldOverride>>;
  /** Field types next to the playground's own. */
  fieldTypes?: FieldTypes;
  /** Collections next to the playground's own. */
  collections?: Readonly<Record<string, ContentModelType<string>>>;
  /** The admin settings of the collections in `collections`. */
  collectionsUi?: Readonly<Record<string, CollectionUi>>;
  /** The workflow states of `pages` other than the ones its options give. */
  pagesWorkflow?: { live: string; draft: string };
  /** The `workflow` option of `presetModuleConfig()`. */
  workflow?: Record<string, WorkflowEntry>;
  /** The names of the transitions of `pages` in the admin, by transition. */
  transitionLabels?: Readonly<Record<string, Record<string, string>>>;
  /** Turns working copies of published pages on. */
  workingCopy?: boolean;
  /** Secondary indexes per collection of the playground's content model. */
  indexes?: Readonly<Record<string, readonly (readonly string[])[]>>;
  /** The `audit` option of `definePreset()`. */
  audit?: { recordChanges?: boolean };
  logger?: Logger;
  /** Changes the module entries `presetModuleConfig()` composed, as a project that writes one by hand does. */
  modules?: (preset: ModuleEntry[]) => ModuleEntry[];
  /** Changes the pipelines the preset composed before they are booted, as a project's `pipelines/index.ts` can. */
  pipelines?: (preset: PipelineDefinition[]) => PipelineDefinition[];
  /** Changes the triggers the preset composed before they are booted, as a project's `kestrel.config.ts` can. */
  triggers?: (preset: TriggerConfig[]) => TriggerConfig[];
  /** Modules of the project's own, by the path its config names them with. */
  ownModules?: Readonly<Record<string, ModuleDefinition>>;
  /** Whether a language of `pages` is public before its required fields are filled in. */
  translatedFieldsOptional?: boolean;
  /** The `search` and `data` options of `presetModuleConfig()`, which add their public index files. */
  search?: boolean;
  data?: Parameters<typeof presetModuleConfig>[0]["data"];
  /** The `presence` option of `presetModuleConfig()`. */
  presence?: { inLists: boolean };
}

const SITE_DEFAULT = "@michaelthielemann/kestrel-site-default";

/** `modules` with `requireTranslatedFields: false` on the route of `pages`, everything else as the preset derived it. */
function withOptionalTranslatedFields(modules: ReturnType<typeof presetModuleConfig>): ReturnType<typeof presetModuleConfig> {
  return modules.map((entry) => {
    if (entry.use !== SITE_DEFAULT) return entry;
    const config = boundaryCast<{ routes: Record<string, Record<string, unknown>> }>(effectiveModuleConfig(entry), "host");
    return { ...entry, config: { routes: { ...config.routes, pages: { ...config.routes.pages, requireTranslatedFields: false } } } };
  });
}

function withIndexes(types: Record<string, ContentModelType<string>>, indexes: Readonly<Record<string, readonly (readonly string[])[]>>): Record<string, ContentModelType<string>> {
  return Object.fromEntries(Object.entries(types).map(([name, type]) => [name, indexes[name] === undefined ? type : { ...type, indexes: indexes[name] }]));
}

/** Boots the playground's content model through the preset into `appRoot`, with the given roles. */
export async function bootPlaygroundPreset(appRoot: string, roles: { roles: Record<string, string[]>; anonymous: string[]; fields?: Record<string, Record<string, string[]>>; anonymousFields?: Record<string, string[]> } = { roles: { admin: ["*"], editor: ["pages.*"] }, anonymous: ["media.read"] }, options: BootOptions = {}): Promise<BootedPreset> {
  const playground = await import("../../../../playground/shared/model");
  const { features: playgroundFeatures } = playground;
  const pageFields = options.pageFields;
  const contentTypes: Record<string, ContentModelType<string>> = { ...playground.contentTypes, ...(pageFields === undefined ? {} : { pages: { ...playground.contentTypes.pages, fields: { ...playground.contentTypes.pages.fields, ...pageFields } } }), ...options.collections };
  const contentModel = { ...playground.contentModel, types: contentTypes };
  const features: Feature[] = [...playgroundFeatures.filter((feature) => options.without?.includes(feature) !== true), ...(options.features ?? []), ...(options.migrations === undefined ? [] : ["migrations" as const])];
  const { default: playgroundUi } = await import("../../../../playground/shared/collections-ui");
  const collectionsUi = {
    ...playgroundUi,
    ...options.collectionsUi,
    pages: {
      ...playgroundUi.pages,
      ...(options.pageOverrides === undefined ? {} : { fieldOverrides: { ...playgroundUi.pages?.fieldOverrides, ...options.pageOverrides } }),
      ...(options.pagesWorkflow === undefined ? {} : { workflow: { field: "status", ...options.pagesWorkflow } }),
      ...(options.transitionLabels === undefined ? {} : { workflowLabels: { transitions: options.transitionLabels } }),
    },
  };
  const { default: playgroundTypes } = await import("../../../../playground/shared/field-types");
  const fieldTypes = { ...playgroundTypes, ...options.fieldTypes };
  const derivedConfig = presetModuleConfig({
    dataDir: appRoot,
    blobstore: { use: "@michaelthielemann/kestrel-blobstore-filesystem", config: { root: resolve(appRoot, "blobs") } },
    model: options.indexes === undefined ? contentModel : { ...contentModel, types: withIndexes(contentModel.types, options.indexes) },
    features,
    collectionsUi,
    fieldTypes,
    media: { replaceOriginals: true },
    ...(options.workflow === undefined ? {} : { workflow: options.workflow }),
    ...(options.workingCopy === true ? { revisions: { workingCopy: true } } : {}),
    roles,
    replication: { siteId: "test-site" },
    ...(options.search === undefined ? {} : { search: options.search }),
    ...(options.data === undefined ? {} : { data: options.data }),
    ...(options.presence === undefined ? {} : { presence: options.presence }),
    bootstrap: { username: "admin", passwordHash: ADMIN_PASSWORD_HASH },
    ...(options.mfa === undefined ? {} : { mfa: options.mfa }),
    ...(options.session === undefined ? {} : { session: options.session }),
    ...(options.buildAssetsPath === undefined ? {} : { buildAssetsPath: options.buildAssetsPath }),
    ...(options.migrations === undefined ? {} : { migrations: options.migrations }),
  });
  const composedConfig = options.translatedFieldsOptional === true ? withOptionalTranslatedFields(derivedConfig) : derivedConfig;
  const moduleConfig = [...(options.modules === undefined ? composedConfig : options.modules(composedConfig)), ...Object.keys(options.ownModules ?? {}).map((use) => ({ use, config: {} }))];
  const preset = definePreset({ modules: moduleConfig, features, collections: contentTypes, collectionsUi, fieldTypes, ...(options.audit === undefined ? {} : { audit: options.audit }), ...(options.data === undefined ? {} : { data: options.data }), ...(options.migrateOnRestore === undefined ? {} : { migrateOnRestore: options.migrateOnRestore }) });
  const config = defineConfig({ modules: moduleConfig, triggers: options.triggers === undefined ? preset.triggers : options.triggers(preset.triggers), http: null });
  const modules = presetModules(config.modules, { "@michaelthielemann/kestrel-insights": insights, ...options.ownModules });
  const pipelines = options.pipelines === undefined ? preset.pipelines : options.pipelines(preset.pipelines);
  const kestrel = await boot(layerBootInput({ config: { ...config, http: null }, modules, pipelines, bundledSchemas: { mode: "none", schemas: {} }, isBlockBody: (key) => isCheckedBody(key, contentTypes, collectionsUi), ...(options.logger === undefined ? {} : { logger: options.logger }) }));
  await kestrel.start();
  const call: BootedPreset["call"] = (pipeline, trigger, input = {}) => kestrel.run(pipeline, { trigger: { kind: "http", name: trigger }, ...input });
  return {
    kestrel,
    features,
    call,
    async login(username, password, code) {
      const run = await call("login", "POST /login", { body: code === undefined ? { username, password } : { username, password, code } });
      const token = typeof run.result === "object" && run.result !== null && "token" in run.result ? run.result.token : undefined;
      if (typeof token !== "string") throw new Error(`expected ${username} to sign in, got ${run.status} ${run.error ?? ""}`);
      return { authorization: `Bearer ${token}` };
    },
  };
}
