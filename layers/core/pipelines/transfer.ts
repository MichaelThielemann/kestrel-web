import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import type { ModuleDefinition } from "@michaelthielemann/kestrel/defineModule";
import { pipelineSteps, type PipelineDefinition, type PipelineEntry } from "@michaelthielemann/kestrel/definePipeline";
import { checkPipelineOf, deriveTransferPipelines, type ExportRoute, type TransferRoute } from "@michaelthielemann/kestrel-transfer-default";
import type { WorkflowUi } from "../collections-ui/workflow";
import { collectionVerbs } from "./capabilities";
import { collectionNames, DEFAULT_COLLECTIONS } from "./collections";
import type { CollectionModel } from "./collections";
import type { PresetEntry } from "./compose";
import { derivedPipelineName, type DerivedPipeline } from "./derived-names";
import { anonymousHolds } from "./field-grants";
import { isRecord, parsedConfigOf, valueOf } from "./module-config";
import { describeRequestBound } from "./request-bound";
import type { Feature, PresetSink } from "./checkPreset";

export type { ExportRoute, TransferRoute } from "@michaelthielemann/kestrel-transfer-default";

export const TRANSFER_MODULE = "@michaelthielemann/kestrel-transfer-default";
/** The `events-queue` lane the import, check and export pipelines of the `transfer` feature run in. */
export const TRANSFER_LANE = "transfer";
/** The read of `settings` an export mirrors: `getSettings` without its link resolution, see {@link settingsExportSteps}. */
export const TRANSFER_SETTINGS_READ = "getAnySettings";
const SETTINGS_READ = "getSettings";
const LINK_RESOLUTION = "site.resolveLinks:";
/** The permissions of the `transfer` feature's routes. */
export const TRANSFER_PERMISSIONS = ["transfer.export", "transfer.import"] as const;
/** Emitted by the routes that open an upload for an import or start an export. */
export const TRANSFER_STARTED_EVENT = "transfer.started";
/** Emitted by the route that starts the import of a checked job. */
export const TRANSFER_CONFIRMED_EVENT = "transfer.confirmed";
/** Emitted by the routes that cancel an import or an export. */
export const TRANSFER_CANCELLED_EVENT = "transfer.cancelled";
/** Emitted by the transfer module once a job ends, with `jobId`, `userId`, `kind`, the counts and the number of failed entries. */
export const TRANSFER_FINISHED_EVENT = "transfer.finished";
/** Emitted by the transfer module once a job ends without finishing, with `jobId`, `userId`, `kind` and `reason`. */
export const TRANSFER_FAILED_EVENT = "transfer.failed";
/** The events of the transfer routes the `audit` feature records. */
export const TRANSFER_AUDITED_EVENTS = [TRANSFER_STARTED_EVENT, TRANSFER_CONFIRMED_EVENT, TRANSFER_CANCELLED_EVENT] as const;

/** The routes of the `transfer` feature behind `transfer.import`; they read, list, report and cancel jobs through the `:import` steps. */
export const TRANSFER_IMPORT_ROUTES = ["createTransferUpload", "uploadTransferPart", "stageTransfer", "readTransferJob", "readRunningTransferJobs", "checkTransferJob", "confirmTransferJob", "cancelTransferJob", "retryTransferJob", "readTransferReport"] as const;
/** The routes of the `transfer` feature behind `transfer.export`; they read, list, report and cancel exports through the `:export` steps. */
export const TRANSFER_EXPORT_ROUTES = ["startTransferExport", "describeTransferExport", "readTransferExport", "readRunningTransferExports", "downloadTransferExport", "cancelTransferExport", "readTransferExportReport"] as const;
const UNSCOPED_STEPS: Readonly<Record<string, string>> = { "transfer.job": "transfer.readJob", "transfer.report": "transfer.readReport", "transfer.cancel": "transfer.cancelJob", "transfer.running": "transfer.readRunning" };

const EVENTS_QUEUE_MODULE = "@michaelthielemann/kestrel-events-queue";
const REFERENCES_MODULE = "@michaelthielemann/kestrel-references-default";
const AUTHZ_MODULE = "@michaelthielemann/kestrel-authz-roles";
const AREA_COLLECTIONS = new Set(["media", "users"]);

const MEDIA_ROUTES: readonly TransferRoute[] = [
  { pipeline: "importMedia", save: "uploadMedia", kind: "upload" },
  { pipeline: "importMediaDetails", save: "updateMedia", kind: "details" },
];
const FRAMING_ROUTE: TransferRoute = { pipeline: "importMediaFraming", save: "setMediaFraming", kind: "framing" };
const USER_ROUTES: readonly TransferRoute[] = [
  { pipeline: "importUser", save: "createUser", kind: "user" },
  { pipeline: "importUpdateUser", save: "updateUser", kind: "updateUser" },
  { pipeline: "importActivateUser", save: "activateUser", kind: "activateUser" },
  { pipeline: "importDeactivateUser", save: "deactivateUser", kind: "deactivateUser" },
];
const AREA_EXPORTS: readonly ExportRoute[] = [
  { pipeline: "exportMediaItems", read: "listMedia", area: "media" },
  { pipeline: "exportUsers", read: "listUsers", area: "users" },
];

/** What {@link presetTransferConfig} derives the transfer routes from: the options `presetModuleConfig()` and `definePreset()` get. */
export interface PresetTransferOptions {
  features: readonly Feature[];
  collections?: Record<string, CollectionModel>;
  collectionsUi?: Record<string, WorkflowUi>;
  /** Per collection, the `json` fields that hold a block tree; an export started with `omitHiddenBlocks` leaves their hidden blocks out. */
  blockFields?: Readonly<Record<string, readonly string[]>>;
}

/** The `routes` and `exports` of a `transfer-default` entry. */
export interface PresetTransferConfig {
  routes: TransferRoute[];
  exports: ExportRoute[];
}

function contentRoute(collection: string, kind: "create" | "update" | "set", save: string | undefined): TransferRoute[] {
  return save === undefined ? [] : [{ pipeline: derivedPipelineName("import", save), save, kind, collection }];
}

function contentRead(name: string, model: CollectionModel, ui: WorkflowUi | undefined): string | undefined {
  if (name === "settings") return TRANSFER_SETTINGS_READ;
  const verbs = collectionVerbs(name, model, ui);
  return model.kind === "multi" ? verbs.listAll : (verbs.getAny ?? verbs.get);
}

/**
 * The `routes` and `exports` of the `transfer-default` entry `presetModuleConfig()` composes: per collection the
 * import pipelines of its save pipelines (`importCreate<X>` and `importUpdate<X>`, `importSet<X>` for a single type)
 * and an export pipeline `export<X>` of its admin read (`listAll<X>`, `getAny<X>` or `get<X>`, `getAnySettings` for
 * `settings`); `importMedia`, `importMediaDetails`, with `images` `importMediaFraming`, and `exportMediaItems`;
 * `importUser`, `importUpdateUser`, `importActivateUser`, `importDeactivateUser` and `exportUsers`. `redirects` takes
 * part only with the `redirects` feature. A hand-written `transfer-default` entry takes both lists from here.
 */
export function presetTransferConfig(options: PresetTransferOptions): PresetTransferConfig {
  const collections = options.collections ?? DEFAULT_COLLECTIONS;
  const routes: TransferRoute[] = [];
  const exports: ExportRoute[] = [];
  for (const [name, model] of Object.entries(collections)) {
    if (AREA_COLLECTIONS.has(name) || (name === "redirects" && !options.features.includes("redirects"))) continue;
    const ui = options.collectionsUi?.[name];
    const verbs = collectionVerbs(name, model, ui);
    if (model.kind === "multi") routes.push(...contentRoute(name, "create", verbs.create), ...contentRoute(name, "update", verbs.update));
    else routes.push(...contentRoute(name, "set", verbs.set));
    const read = contentRead(name, model, ui);
    const blockFields = options.blockFields?.[name] ?? [];
    if (read !== undefined) exports.push({ pipeline: derivedPipelineName("export", collectionNames(name).plural), read, area: "content", collection: name, ...(blockFields.length === 0 ? {} : { blockFields: [...blockFields] }) });
  }
  routes.push(...MEDIA_ROUTES, ...(options.features.includes("images") ? [FRAMING_ROUTE] : []), ...USER_ROUTES);
  exports.push(...AREA_EXPORTS);
  return { routes, exports };
}

/**
 * The steps of `getAnySettings`, the read a settings export mirrors: those of `getSettings` without its link
 * resolution, so the export holds the stored document, and whatever a project adds to `getSettings` to narrow it
 * narrows the export as well.
 */
export function settingsExportSteps<S extends string>(getSettings: readonly PipelineEntry<S>[]): PipelineEntry<S>[] {
  return getSettings.filter((entry) => typeof entry !== "string" || !entry.startsWith(LINK_RESOLUTION));
}

/** The pipelines with `getAnySettings` built from `getSettings` by {@link settingsExportSteps}, and without it when there is no `getSettings`. */
export function withSettingsExport(pipelines: Record<string, PresetEntry[]>): Record<string, PresetEntry[]> {
  const read = pipelines[SETTINGS_READ];
  if (!Object.hasOwn(pipelines, TRANSFER_SETTINGS_READ)) return pipelines;
  if (read === undefined) return Object.fromEntries(Object.entries(pipelines).filter(([name]) => name !== TRANSFER_SETTINGS_READ));
  return { ...pipelines, [TRANSFER_SETTINGS_READ]: settingsExportSteps(read) };
}

function withBootedSettingsExport(pipelines: readonly PipelineDefinition[], exports: readonly ExportRoute[]): readonly PipelineDefinition[] {
  const read = pipelines.find((pipeline) => pipeline.name === SETTINGS_READ);
  if (read === undefined || !exports.some((route) => route.read === TRANSFER_SETTINGS_READ)) return pipelines;
  return pipelines.map((pipeline) => (pipeline.name === TRANSFER_SETTINGS_READ ? { name: TRANSFER_SETTINGS_READ, steps: settingsExportSteps(read.steps) } : pipeline));
}

/** What a hand-written `events-queue` entry needs for the `transfer` feature; see {@link transferQueueConfig}. */
export interface TransferQueueConfig {
  lanes: Record<string, string[]>;
  /** The least `maxAttempts` the queue may have: one above the transfer module's own, which gives up first. */
  maxAttempts: number;
}

/** The transfer module's `maxAttempts` when its config names none. */
export const TRANSFER_DEFAULT_MAX_ATTEMPTS = 3;

function derivedNames(routes: readonly TransferRoute[], exports: readonly ExportRoute[]): string[] {
  return [...routes.flatMap((route) => [route.pipeline, checkPipelineOf(route.pipeline)]), ...exports.map((route) => route.pipeline)];
}

/**
 * The `lanes` entry and the least `maxAttempts` an `events-queue` entry needs for a `transfer-default` entry with
 * these `routes`, `exports` and `maxAttempts`: every derived import, check and export pipeline in the lane
 * `transfer`, so a long import does not hold up the editors' events, and a queue that retries longer than the
 * module. Merge it into a hand-written entry: `lanes: { ...lanes, ...queue.lanes }` and
 * `maxAttempts: Math.max(maxAttempts, queue.maxAttempts)`.
 */
export function transferQueueConfig(transfer: { routes: readonly TransferRoute[]; exports?: readonly ExportRoute[]; maxAttempts?: number }): TransferQueueConfig {
  return {
    lanes: { [TRANSFER_LANE]: derivedNames(transfer.routes, transfer.exports ?? []) },
    maxAttempts: (transfer.maxAttempts ?? TRANSFER_DEFAULT_MAX_ATTEMPTS) + 1,
  };
}

/** The roles with `transfer.export` and `transfer.import` added to each of `admins` that does not hold them yet. */
export function withTransferRights(roles: Record<string, string[]>, admins: readonly string[]): Record<string, string[]> {
  return Object.fromEntries(Object.entries(roles).map(([role, grants]) => {
    if (!admins.includes(role)) return [role, grants];
    const missing = TRANSFER_PERMISSIONS.filter((permission) => !anonymousHolds(grants, permission));
    return [role, missing.length === 0 ? grants : [...grants, ...missing]];
  }));
}

interface Entry {
  use: string;
  config?: unknown;
  defaults?: { from: string; values: Record<string, unknown> } | undefined;
}

function isRoute(value: unknown): value is TransferRoute {
  return isRecord(value) && typeof value.pipeline === "string" && typeof value.save === "string" && typeof value.kind === "string";
}

function isExportRoute(value: unknown): value is ExportRoute {
  return isRecord(value) && typeof value.pipeline === "string" && typeof value.read === "string" && typeof value.area === "string";
}

function listOf<T>(value: unknown, guard: (item: unknown) => item is T): T[] {
  return Array.isArray(value) ? value.filter(guard) : [];
}

function writes(entry: Entry, key: string): boolean {
  return isRecord(entry.config) && key in entry.config;
}

const MEDIA_OWNER = "the media library";
const ACCOUNTS_OWNER = "the user accounts";
const MEDIA_KINDS: readonly string[] = ["upload", "details", "framing"];

function ownerOf(collection: string | undefined, ofMedia: boolean): string {
  return collection === undefined ? (ofMedia ? MEDIA_OWNER : ACCOUNTS_OWNER) : `collection "${collection}"`;
}

/** The import and export pipelines the `transfer-default` entry in `modules` names, with what each belongs to. */
export function transferPipelines(modules: readonly { use: string; config?: unknown }[]): DerivedPipeline[] {
  const entry = modules.find((candidate) => candidate.use === TRANSFER_MODULE);
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry);
  if (!isRecord(config)) return [];
  return [
    ...listOf(config.routes, isRoute).map(({ pipeline, save, kind, collection }) => ({ pipeline, source: save, owner: ownerOf(collection, MEDIA_KINDS.includes(kind)) })),
    ...listOf(config.exports, isExportRoute).map(({ pipeline, read, area, collection }) => ({ pipeline, source: read, owner: ownerOf(collection, area === "media") })),
  ];
}

function moduleOfStep(modules: readonly Pick<ModuleDefinition, "name">[]): (step: string) => string | undefined {
  const owners = new Map<string, string | undefined>();
  for (const { name } of modules) {
    const prefix = name.split("/", 1)[0] ?? name;
    owners.set(prefix, owners.has(prefix) ? undefined : name);
  }
  return (step) => owners.get(step.split(".", 1)[0] ?? step);
}

/** What {@link withTransferPipelines} reads and returns. */
export interface TransferWiring<E extends Entry> {
  modules: readonly E[];
  triggers: readonly TriggerConfig[];
  pipelines: readonly PipelineDefinition[];
}

/**
 * Adds the import, check and export pipelines of the `transfer-default` entry in `modules`, derived with
 * `deriveTransferPipelines` from `pipelines` (the final list: the preset's and the project's own), and the event
 * triggers that run them. Routes and exports the preset derived (not written in the entry's `config`) whose save or
 * read pipeline is not in `pipelines` are left out, of the entry and of its `transfer` lane; written ones are kept,
 * so the module's boot check names them. When an export reads `getAnySettings`, a booted `getAnySettings` is built
 * anew from the booted `getSettings` ({@link settingsExportSteps}). Without such an entry everything is returned as given.
 */
export function withTransferPipelines<E extends Entry>(wiring: TransferWiring<E>, definitions: readonly Pick<ModuleDefinition, "name">[]): TransferWiring<E> {
  const entry = wiring.modules.find((candidate) => candidate.use === TRANSFER_MODULE);
  if (entry === undefined) return wiring;
  const effective = effectiveModuleConfig(entry);
  const config = isRecord(effective) ? effective : {};
  const configured = listOf(config.exports, isExportRoute);
  const pipelines = withBootedSettingsExport(wiring.pipelines, configured);
  const booted = new Set(pipelines.map((pipeline) => pipeline.name));
  const routes = listOf(config.routes, isRoute).filter((route) => writes(entry, "routes") || booted.has(route.save));
  const exports = configured.filter((route) => writes(entry, "exports") || booted.has(route.read));
  const derived = deriveTransferPipelines(pipelines, routes, { moduleOf: moduleOfStep(definitions) }, exports);
  const lane = transferQueueConfig({ routes, exports }).lanes[TRANSFER_LANE] ?? [];
  const modules = wiring.modules.map((candidate): E => {
    if (candidate === entry && candidate.defaults !== undefined) {
      return { ...candidate, defaults: { ...candidate.defaults, values: { ...candidate.defaults.values, ...(writes(entry, "routes") ? {} : { routes }), ...(writes(entry, "exports") ? {} : { exports }) } } };
    }
    if (candidate.use !== EVENTS_QUEUE_MODULE || candidate.defaults === undefined) return candidate;
    const lanes = candidate.defaults.values.lanes;
    const written = isRecord(candidate.config) && isRecord(candidate.config.lanes) && TRANSFER_LANE in candidate.config.lanes;
    if (written || !isRecord(lanes) || !(TRANSFER_LANE in lanes)) return candidate;
    return { ...candidate, defaults: { ...candidate.defaults, values: { ...candidate.defaults.values, lanes: { ...lanes, [TRANSFER_LANE]: lane } } } };
  });
  return { modules, triggers: [...wiring.triggers, ...derived.triggers], pipelines: [...pipelines, ...derived.pipelines] };
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function rolesHolding(modules: readonly { use: string; config?: unknown }[], permission: string): string[] {
  const config = parsedConfigOf(modules, AUTHZ_MODULE);
  const roles = config === undefined ? undefined : valueOf(config, "roles");
  return isRecord(roles) ? Object.entries(roles).filter(([, grants]) => anonymousHolds(strings(grants), permission)).map(([role]) => role) : [];
}

function numberOf(modules: readonly { use: string; config?: unknown }[], use: typeof EVENTS_QUEUE_MODULE | typeof TRANSFER_MODULE, key: string): number | undefined {
  const config = parsedConfigOf(modules, use);
  const value = config === undefined ? undefined : valueOf(config, key);
  return typeof value === "number" ? value : undefined;
}

function kindOf(pipeline: string): "import" | "export" | undefined {
  if ((TRANSFER_IMPORT_ROUTES as readonly string[]).includes(pipeline)) return "import";
  if ((TRANSFER_EXPORT_ROUTES as readonly string[]).includes(pipeline)) return "export";
  return undefined;
}

function checkTransferOverrides(pipelines: Record<string, readonly PresetEntry[]>, overridden: ReadonlySet<string>, sink: PresetSink): void {
  if (overridden.has(TRANSFER_SETTINGS_READ)) {
    sink.warn({ code: "preset/transfer-settings-read-override", pipeline: TRANSFER_SETTINGS_READ, message: `preset: override for "${TRANSFER_SETTINGS_READ}" is replaced: feature "transfer" builds it from the steps of "${SETTINGS_READ}" without its link resolution, so the settings export reads what the editors read`, hint: `override "${SETTINGS_READ}" to narrow both` });
  }
  for (const name of overridden) {
    const entries = pipelines[name];
    if (entries === undefined) continue;
    const kind = kindOf(name);
    for (const entry of pipelineSteps(entries)) {
      const scoped = UNSCOPED_STEPS[entry];
      if (scoped === undefined) continue;
      const replacement = kind === undefined ? `"${scoped}:import" or "${scoped}:export"` : `"${scoped}:${kind}"`;
      sink.report({ code: "preset/transfer-unscoped-step", pipeline: name, message: `preset: override for "${name}" runs "${entry}", which serves import and export jobs alike – a holder of one transfer permission would read, list or cancel the jobs of the other; run ${replacement} instead` });
    }
  }
}

/**
 * The `checkPreset()` rules of the `transfer` feature on the preset's part of the pipeline list: it needs
 * `eventsQueue`; every import, check and export pipeline derived from the preset's pipelines runs in a lane of the
 * queue, and the queue retries longer than the transfer module; a route whose save or read pipeline the preset
 * does not compose is named; some role holds each transfer permission; `references-default` indexes the links in
 * `richtext` fields, so an import can rewrite them; an override in `overridden` runs no step that serves both kinds
 * of job, and an override of `getAnySettings`, which the feature builds anew, is named.
 */
export function checkTransfer(features: ReadonlySet<Feature>, modules: readonly { use: string; config?: unknown }[], pipelines: Record<string, readonly PresetEntry[]>, sink: PresetSink, overridden: ReadonlySet<string> = new Set()): void {
  if (!features.has("transfer")) return;
  checkTransferOverrides(pipelines, overridden, sink);
  if (!features.has("eventsQueue")) {
    sink.report({ code: "preset/transfer-needs-events-queue", message: 'preset: feature "transfer" needs the "eventsQueue" feature – every entry of an import or export runs as a queued event, retried and in a lane of its own' });
  }
  const transfer = parsedConfigOf(modules, TRANSFER_MODULE);
  if (transfer === undefined) return;
  const routes = listOf(valueOf(transfer, "routes"), isRoute);
  const exports = listOf(valueOf(transfer, "exports"), isExportRoute);
  const composed = Object.entries(pipelines).map(([name, steps]): PipelineDefinition => ({ name, steps }));
  for (const route of [...routes.map((route) => ({ pipeline: route.pipeline, source: route.save })), ...exports.map((route) => ({ pipeline: route.pipeline, source: route.read }))]) {
    if (Object.hasOwn(pipelines, route.source)) continue;
    sink.warn({ code: "preset/transfer-source-missing", pipeline: route.pipeline, message: `preset: feature "transfer" derives "${route.pipeline}" from pipeline "${route.source}", which the preset does not compose, so that part of a transfer file is not imported or exported unless pipelines/index.ts defines it`, hint: `define "${route.source}" in pipelines/index.ts, or remove the route of "${route.pipeline}"` });
  }
  const derived = deriveTransferPipelines(composed, routes, { describe: describeRequestBound }, exports);
  for (const refused of derived.refused) {
    if (refused.step === undefined) continue;
    sink.report({ code: "preset/transfer-request-bound", pipeline: refused.pipeline, message: `preset: feature "transfer" cannot import or export through pipeline "${refused.pipeline}": ${refused.message} – move the step out of that pipeline, or exclude its transfer route` });
  }
  if (modules.some((entry) => entry.use === EVENTS_QUEUE_MODULE)) {
    const queue = parsedConfigOf(modules, EVENTS_QUEUE_MODULE);
    const lanes = queue === undefined ? undefined : valueOf(queue, "lanes");
    const laned = new Set(isRecord(lanes) ? Object.values(lanes).flatMap(strings) : []);
    const unlaned = derived.pipelines.map((pipeline) => pipeline.name).filter((name) => !laned.has(name));
    if (unlaned.length > 0) {
      sink.report({ code: "preset/transfer-lane", pipeline: unlaned[0], message: `preset: module "${EVENTS_QUEUE_MODULE}" runs ${unlaned.map((name) => `"${name}"`).join(", ")} in no lane – a long import would hold up the editors' events; merge transferQueueConfig() into the entry, or use presetModuleConfig()` });
    }
    const queueAttempts = numberOf(modules, EVENTS_QUEUE_MODULE, "maxAttempts");
    const transferAttempts = numberOf(modules, TRANSFER_MODULE, "maxAttempts") ?? TRANSFER_DEFAULT_MAX_ATTEMPTS;
    if (queueAttempts !== undefined && queueAttempts <= transferAttempts) {
      sink.report({ code: "preset/transfer-attempts", message: `preset: module "${EVENTS_QUEUE_MODULE}" gives up after ${String(queueAttempts)} attempts, not later than "${TRANSFER_MODULE}" (${String(transferAttempts)}) – an entry would end in the dead letters instead of failing in the report; raise the queue's maxAttempts to at least ${String(transferAttempts + 1)}` });
    }
  }
  for (const permission of TRANSFER_PERMISSIONS) {
    if (rolesHolding(modules, permission).length > 0) continue;
    sink.warn({ code: "preset/transfer-no-role", message: `preset: no role of "${AUTHZ_MODULE}" holds "${permission}", so nobody can use that part of the transfer routes`, hint: "grant it to the administrators' role" });
  }
  const references = parsedConfigOf(modules, REFERENCES_MODULE);
  if (references !== undefined && valueOf(references, "richtextLinks") !== true) {
    sink.warn({ code: "preset/transfer-richtext-links", message: `preset: module "${REFERENCES_MODULE}" does not index the links in richtext fields (richtextLinks): an import with new ids cannot rewrite them, so it is refused for collections that hold such links`, hint: "set richtextLinks: true, or build the list with presetModuleConfig()" });
  }
}
