import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { deriveBulkPipelines, type BulkRoute } from "@michaelthielemann/kestrel-bulk-default";
import type { TriggerConfig } from "@michaelthielemann/kestrel/defineConfig";
import { isAtomicGroup, pipelineSteps, type PipelineDefinition } from "@michaelthielemann/kestrel/definePipeline";
import { resolveWorkflow } from "../collections-ui/workflow";
import type { WorkflowUi } from "../collections-ui/workflow";
import { collectionVerbs } from "./capabilities";
import { collectionNames, DEFAULT_COLLECTIONS } from "./collections";
import type { CollectionModel } from "./collections";
import type { PresetEntry } from "./compose";
import { derivedPipelineName, type DerivedPipeline } from "./derived-names";
import { MEDIA_TRASH_PIPELINES, mediaTrashEnabled } from "./media-trash";
import { isRecord, parsedConfigOf, valueOf } from "./module-config";
import { describeRequestBound } from "./request-bound";
import { resolveWorkflowDefinitions, transitionPipelineNames } from "./workflow";
import type { WorkflowDefinitions } from "./workflow";
import type { Feature, PresetSink } from "./checkPreset";

export type { BulkRoute } from "@michaelthielemann/kestrel-bulk-default";

export const BULK_MODULE = "@michaelthielemann/kestrel-bulk-default";
/** The `events-queue` lane the pipelines of the `bulk` feature that run the entries of a job share. */
export const BULK_LANE = "bulk";
/** The action that deletes the entries, into the trash where a collection has one. */
export const BULK_DELETE_ACTION = "delete";
export const BULK_ADVANCE_PIPELINE = "advanceBulkJobs";
export const BULK_REMOVE_USER_PIPELINE = "removeUserBulkJobs";
/** The routes of the `bulk` feature that serve the jobs: the signed-in user's own ones, behind sign-in and a role, never behind a permission. */
export const BULK_JOB_ROUTES = ["listBulkJobs", "readBulkJob", "cancelBulkJob", "retryBulkJob", "removeBulkJob"] as const;
/** Emitted by the bulk module for a job that ended with failures or was stopped, with `jobId`, `userId`, `action`, `collection`, `state` and `failed`. */
export const BULK_FINISHED_EVENT = "bulk.finished";
/** The module's `maxAttempts` when its config names none. */
export const BULK_DEFAULT_MAX_ATTEMPTS = 3;

const MEDIA_COLLECTION = "media";
const EVENTS_QUEUE_MODULE = "@michaelthielemann/kestrel-events-queue";
const START_STEP = "bulk.start:";
const START_PREFIX = "startBulk";
const RELAY_STEP = "events.relay";
const ANNOUNCE_STEP = "site.announcePaths";
const RESUME_PATHS_STEP = "site.resumePaths";

/** What {@link bulkActions} reads: the options `presetModuleConfig()` and `definePreset()` get. */
export interface PresetBulkOptions {
  features: readonly Feature[];
  collections?: Record<string, CollectionModel>;
  collectionsUi?: Record<string, WorkflowUi>;
  /** The module list; its media entry says whether files have a trash, and with the `workflow` feature its `workflow-default` entry names the transitions. */
  modules?: readonly { use: string; config?: unknown }[];
}

/** One action the `bulk` feature runs on many entries of a collection or on many files. */
export interface BulkAction {
  /** The collection, `media` for files. */
  collection: string;
  /** The last segment of the start route, and the name the job carries. */
  action: string;
  /** The permission of the action on a single entry, which starting it takes too. */
  permission: string;
  /** The pipeline behind the start route. */
  start: string;
  /** The pipeline each entry runs and the one it is derived from. */
  route: BulkRoute;
  /** The fields the server sets in the body of every entry, the state `publish` and `unpublish` stand for; a start that names another value is refused. */
  set?: Readonly<Record<string, string>>;
}

/** The step a start pipeline ends with. */
export function bulkStartStep({ action, route, set = {} }: Pick<BulkAction, "action" | "route" | "set">): `bulk.start:${string}` {
  const fields = Object.entries(set).map(([field, value]) => `&set.${encodeURIComponent(field)}=${encodeURIComponent(value)}`);
  return `bulk.start:${route.pipeline}?action=${action}${fields.join("")}`;
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function collectionActions(collection: string, model: CollectionModel, ui: WorkflowUi | undefined, transitions: Readonly<Record<string, { permission: string }>> | undefined): BulkAction[] {
  if (model.kind !== "multi") return [];
  const verbs = collectionVerbs(collection, model, ui);
  const { singular } = collectionNames(collection);
  const start = (action: string): string => `${START_PREFIX}${singular}${capitalize(action)}`;
  const changed = (action: string, permission: string, source: string): BulkAction => ({ collection, action, permission, start: start(action), route: { pipeline: derivedPipelineName("bulk", source), source, kind: "change", collection } });
  const actions: BulkAction[] = [];
  const workflow = resolveWorkflow(collection, model, ui);
  if (transitions !== undefined) {
    for (const [action, { permission }] of Object.entries(transitions)) {
      if (action !== BULK_DELETE_ACTION) actions.push(changed(action, permission, transitionPipelineNames(collection, action).run));
    }
  } else if (verbs.update !== undefined && workflow !== undefined) {
    const saved = (action: string, state: string): BulkAction => ({ ...changed(action, `${collection}.write`, verbs.update ?? ""), set: { [workflow.field]: state } });
    actions.push(saved("publish", workflow.live), saved("unpublish", workflow.draft));
  }
  if (verbs.delete !== undefined) {
    actions.push({ collection, action: BULK_DELETE_ACTION, permission: `${collection}.delete`, start: start(BULK_DELETE_ACTION), route: { pipeline: derivedPipelineName("bulk", verbs.delete), source: verbs.delete, kind: "delete", collection } });
  }
  return actions;
}

/** The actions the `bulk` feature offers on files: `move`, and `delete`, which deletes for good, from the trash where `trash` says that the site has one. */
export function bulkMediaActions(trash: boolean): BulkAction[] {
  const of = (action: string, permission: string, source: string, kind: BulkRoute["kind"]): BulkAction => ({ collection: MEDIA_COLLECTION, action, permission, start: `${START_PREFIX}Media${capitalize(action)}`, route: { pipeline: derivedPipelineName("bulk", source), source, kind } });
  return [of("move", "media.write", "updateMedia", "moveMedia"), of(BULK_DELETE_ACTION, "media.delete", trash ? MEDIA_TRASH_PIPELINES.purgeItem : "deleteMedia", "deleteMedia")];
}

function definitionsOf({ features, collections, modules }: PresetBulkOptions): WorkflowDefinitions {
  const resolved = features.includes("workflow") ? resolveWorkflowDefinitions(modules ?? [], collections ?? DEFAULT_COLLECTIONS) : undefined;
  return resolved !== undefined && "definitions" in resolved ? resolved.definitions : {};
}

/**
 * The actions the `bulk` feature offers per collection with several entries: every transition of its workflow, or, where
 * the status is a plain field, `publish` and `unpublish` through the pipeline that saves an entry, and `delete`. A
 * transition named `delete` has no action of its own. The {@link bulkMediaActions} follow, for the trash the media entry of
 * `modules` configures.
 */
export function bulkActions(options: PresetBulkOptions): BulkAction[] {
  const collections = options.collections ?? DEFAULT_COLLECTIONS;
  return [...bulkActionsWith(definitionsOf(options), collections, options.collectionsUi), ...bulkMediaActions(mediaTrashEnabled(options.modules))];
}

/** The {@link bulkActions} of `collections` with the workflow definitions already resolved. */
export function bulkActionsWith(definitions: WorkflowDefinitions, collections: Readonly<Record<string, CollectionModel>>, collectionsUi?: Readonly<Record<string, WorkflowUi>>): BulkAction[] {
  return Object.entries(collections).flatMap(([name, model]) => collectionActions(name, model, collectionsUi?.[name], definitions[name]?.transitions));
}

/** The pipelines that run the {@link bulkActions} the `bulk-default` entry in `modules` has a route for, with the collection each belongs to. */
export function bulkPipelines(options: PresetBulkOptions): DerivedPipeline[] {
  const configured = new Set(configuredBulkRoutes(options.modules ?? []).map((route) => route.pipeline));
  return bulkActions(options).filter(({ route }) => configured.has(route.pipeline)).map(({ collection, route }) => ({ pipeline: route.pipeline, source: route.source, owner: collection === MEDIA_COLLECTION ? "the media library" : `collection "${collection}"` }));
}

/** The `routes` of the `bulk-default` entry `presetModuleConfig()` composes: one per pipeline the {@link bulkActions} run. A hand-written entry takes them from here. */
export function presetBulkConfig(options: PresetBulkOptions): { routes: BulkRoute[] } {
  return { routes: [...new Map(bulkActions(options).map(({ route }) => [route.pipeline, route])).values()] };
}

/** What a hand-written `events-queue` entry needs for the `bulk` feature; see {@link bulkQueueConfig}. */
export interface BulkQueueConfig {
  lanes: Record<string, string[]>;
  /** The least `maxAttempts` the queue may have: one above the bulk module's own, which gives up first. */
  maxAttempts: number;
}

/**
 * The `lanes` entry and the least `maxAttempts` an `events-queue` entry needs for a `bulk-default` entry with these
 * `routes` and `maxAttempts`: the pipelines of all actions in the lane `bulk`, so a long job does not hold up the
 * editors' events, and a queue that retries longer than the module. Merge it into a hand-written entry:
 * `lanes: { ...lanes, ...queue.lanes }` and `maxAttempts: Math.max(maxAttempts, queue.maxAttempts)`.
 */
export function bulkQueueConfig(bulk: { routes: readonly BulkRoute[]; maxAttempts?: number }): BulkQueueConfig {
  return {
    lanes: { [BULK_LANE]: bulk.routes.map((route) => route.pipeline) },
    maxAttempts: (bulk.maxAttempts ?? BULK_DEFAULT_MAX_ATTEMPTS) + 1,
  };
}

interface Entry {
  use: string;
  config?: unknown;
  defaults?: { from: string; values: Record<string, unknown> } | undefined;
}

function isRoute(value: unknown): value is BulkRoute {
  return isRecord(value) && typeof value.pipeline === "string" && typeof value.source === "string" && typeof value.kind === "string";
}

function routesIn(config: unknown): BulkRoute[] {
  return isRecord(config) && Array.isArray(config.routes) ? config.routes.filter(isRoute) : [];
}

/** The routes of the `bulk-default` entry in `modules`, none without the entry. */
export function configuredBulkRoutes(modules: readonly { use: string; config?: unknown }[]): BulkRoute[] {
  const entry = modules.find((candidate) => candidate.use === BULK_MODULE);
  return entry === undefined ? [] : routesIn(effectiveModuleConfig(entry));
}

function writesRoutes(entry: Pick<Entry, "config">): boolean {
  return isRecord(entry.config) && "routes" in entry.config;
}

function startedBy(steps: readonly PresetEntry[]): string[] {
  return pipelineSteps(steps).flatMap((spec) => (spec.startsWith(START_STEP) ? [spec.slice(START_STEP.length).split("?", 1)[0] ?? ""] : []));
}

/** What {@link withBulkPipelines} reads and returns. */
export interface BulkWiring<E extends Entry> {
  modules: readonly E[];
  triggers: readonly TriggerConfig[];
  pipelines: readonly PipelineDefinition[];
}

/** An action the feature does not run as a job, with the cause in `message` and the fix in `hint`. */
export interface LeftBulkRoute {
  code: "preset/bulk-not-derivable" | "preset/bulk-source-unrouted";
  /** The pipeline each entry of a job would run. */
  pipeline: string;
  message: string;
  hint: string;
}

function notDerivable({ pipeline, message }: { pipeline: string; message: string }): LeftBulkRoute {
  return { code: "preset/bulk-not-derivable", pipeline, message: `preset: feature "bulk" does not run "${pipeline}" as a job, so the admin runs that action entry by entry from the browser: "${pipeline}" ${message}`, hint: `change the pipeline the message names, or exclude the pipelines that start "${pipeline}"` };
}

function unrouted({ pipeline, source }: BulkRoute): LeftBulkRoute {
  return { code: "preset/bulk-source-unrouted", pipeline, message: `preset: feature "bulk" does not run "${pipeline}" as a job: no HTTP trigger runs "${source}", the pipeline of the single action, so a job would act past the route the project uses instead`, hint: `let the route of the single action run "${source}" and define that pipeline with your own steps in pipelines/index.ts, or exclude the pipelines that start "${pipeline}"` };
}

function madeUpFor(pipeline: PipelineDefinition | undefined, { modules, triggers, pipelines }: BulkWiring<Entry>): string[] {
  const scheduled = new Set(triggers.flatMap((trigger) => ("cron" in trigger ? [trigger.pipeline] : [])));
  const covered = new Set([
    ...(modules.some((entry) => entry.use === EVENTS_QUEUE_MODULE) ? [RELAY_STEP] : []),
    ...(pipelines.some(({ name, steps }) => scheduled.has(name) && pipelineSteps(steps).includes(RESUME_PATHS_STEP)) ? [ANNOUNCE_STEP] : []),
  ]);
  const steps = pipeline?.steps ?? [];
  return [...new Set(pipelineSteps(steps.slice(steps.findIndex((entry) => isAtomicGroup(entry)) + 1)))].filter((spec) => covered.has(spec));
}

function lanesWithout(gone: ReadonlySet<string>, lanes: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(lanes).map(([lane, pipelines]) => [lane, Array.isArray(pipelines) ? pipelines.filter((pipeline: unknown) => typeof pipeline !== "string" || !gone.has(pipeline)) : pipelines]));
}

function queueFor<E extends Entry>(queue: E, kept: ReadonlySet<string>, gone: ReadonlySet<string>): E {
  const { config, defaults } = queue;
  const composed = defaults?.values.lanes;
  return {
    ...queue,
    ...(isRecord(config) && isRecord(config.lanes) ? { config: { ...config, lanes: lanesWithout(gone, config.lanes) } } : {}),
    ...(defaults !== undefined && isRecord(composed) && BULK_LANE in composed ? { defaults: { ...defaults, values: { ...defaults.values, lanes: { ...composed, [BULK_LANE]: [...kept] } } } } : {}),
  };
}

/**
 * Adds the pipelines that run the entries of a job, derived with `deriveBulkPipelines` from `pipelines` (the final list:
 * the preset's and the project's own) for the routes of the `bulk-default` entry in `modules`, and the event triggers that
 * run them. A route the preset derived (not written in the entry's `config`) is left out of the entry, of its `bulk` lane
 * and with its start pipelines and their routes when its source is not in `pipelines`, when no pipeline starts it, or, which
 * `left` reports, when no HTTP trigger runs its source or its source cannot run for an entry of a job. A written route is
 * kept as it is, so the module's boot check names it, but without an HTTP trigger for its source the preset's start
 * pipelines go, and with them the route, unless a pipeline of the project's own starts it: a job stored before then stops
 * instead of acting past the route the project uses now. The lanes of a written queue entry lose the pipelines left out,
 * which the queue would refuse at boot. A route the preset derived names in `madeUpFor` the steps behind the write that the event queue or a
 * schedule makes up for. `describe` answers what the project knows of a step before the boot; a step it does not know is
 * judged by what the preset knows of it. Without such an entry everything is returned as given.
 */
export function withBulkPipelines<E extends Entry>(wiring: BulkWiring<E>, describe: NonNullable<Parameters<typeof deriveBulkPipelines>[2]>["describe"] = () => undefined): BulkWiring<E> & { left: LeftBulkRoute[] } {
  const entry = wiring.modules.find((candidate) => candidate.use === BULK_MODULE);
  if (entry === undefined) return { ...wiring, left: [] };
  const written = writesRoutes(entry);
  const booted = new Set(wiring.pipelines.map((pipeline) => pipeline.name));
  const started = new Set(wiring.pipelines.flatMap((pipeline) => startedBy(pipeline.steps)));
  const configured = configuredBulkRoutes(wiring.modules);
  const routed = new Set(wiring.triggers.flatMap((trigger) => ("http" in trigger ? [trigger.pipeline] : [])));
  const offered = configured.filter((route) => booted.has(route.source) && started.has(route.pipeline));
  const ownStarts = new Set(wiring.pipelines.flatMap(({ name, steps }) => (name.startsWith(START_PREFIX) ? [] : startedBy(steps))));
  const bypassing = configured.filter((route) => booted.has(route.source) && !routed.has(route.source));
  const past = bypassing.filter((route) => (written && !ownStarts.has(route.pipeline)) || started.has(route.pipeline));
  const wanted = written ? configured.filter((route) => !past.includes(route) || ownStarts.has(route.pipeline)) : offered.filter((route) => !past.includes(route));
  const derived = deriveBulkPipelines(wiring.pipelines, wanted, { describe: (spec) => describe(spec) ?? describeRequestBound(spec) });
  const refused = new Set(written ? [] : derived.refused.map((problem) => problem.pipeline));
  const routes = wanted.filter((route) => !refused.has(route.pipeline)).map((route): BulkRoute => {
    const covered = written ? [] : madeUpFor(derived.pipelines.find(({ name }) => name === route.pipeline), wiring);
    return covered.length === 0 ? route : { ...route, madeUpFor: covered };
  });
  const kept = new Set(routes.map((route) => route.pipeline));
  const gone = new Set(configured.map((route) => route.pipeline).filter((pipeline) => !kept.has(pipeline)));
  const closed = new Set(past.map((route) => route.pipeline));
  const unstarted = new Set(wiring.pipelines.filter(({ name, steps }) => startedBy(steps).some((pipeline) => gone.has(pipeline) || (closed.has(pipeline) && name.startsWith(START_PREFIX)))).map((pipeline) => pipeline.name));
  const modules = wiring.modules.map((candidate): E => {
    if (candidate === entry && written) return gone.size === 0 || !isRecord(candidate.config) ? candidate : { ...candidate, config: { ...candidate.config, routes } };
    if (candidate === entry) return candidate.defaults === undefined ? candidate : { ...candidate, defaults: { ...candidate.defaults, values: { ...candidate.defaults.values, routes } } };
    return candidate.use === EVENTS_QUEUE_MODULE ? queueFor(candidate, kept, gone) : candidate;
  });
  return {
    modules,
    triggers: [...wiring.triggers.filter((trigger) => !unstarted.has(trigger.pipeline)), ...derived.triggers],
    pipelines: [...wiring.pipelines.filter((pipeline) => !unstarted.has(pipeline.name)), ...derived.pipelines],
    left: [...past.map(unrouted), ...derived.refused.filter((problem) => refused.has(problem.pipeline)).map(notDerivable)],
  };
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function attemptsOf(modules: readonly { use: string; config?: unknown }[], use: typeof EVENTS_QUEUE_MODULE | typeof BULK_MODULE): number | undefined {
  const config = parsedConfigOf(modules, use);
  const value = config === undefined ? undefined : valueOf(config, "maxAttempts");
  return typeof value === "number" ? value : undefined;
}

function checkQueue(modules: readonly { use: string; config?: unknown }[], derived: readonly PipelineDefinition[], sink: PresetSink): void {
  const queue = parsedConfigOf(modules, EVENTS_QUEUE_MODULE);
  if (queue === undefined) return;
  const lanes = valueOf(queue, "lanes");
  const laned = new Set(isRecord(lanes) ? Object.values(lanes).flatMap(strings) : []);
  const unlaned = derived.map((pipeline) => pipeline.name).filter((name) => !laned.has(name));
  if (unlaned.length > 0) {
    sink.report({ code: "preset/bulk-lane", pipeline: unlaned[0], message: `preset: module "${EVENTS_QUEUE_MODULE}" runs ${unlaned.map((name) => `"${name}"`).join(", ")} in no lane – a long job would hold up the editors' events; merge bulkQueueConfig() into the entry, or use presetModuleConfig()` });
  }
  const queueAttempts = attemptsOf(modules, EVENTS_QUEUE_MODULE);
  const bulkAttempts = attemptsOf(modules, BULK_MODULE) ?? BULK_DEFAULT_MAX_ATTEMPTS;
  if (queueAttempts !== undefined && queueAttempts <= bulkAttempts) {
    sink.report({ code: "preset/bulk-attempts", message: `preset: module "${EVENTS_QUEUE_MODULE}" gives up after ${String(queueAttempts)} attempts, not later than "${BULK_MODULE}" (${String(bulkAttempts)}) – an entry a job reports as failed would lie in the dead letters as well; raise the queue's maxAttempts to at least ${String(bulkAttempts + 1)}` });
  }
}

/** What {@link checkBulk} reads: the options of `definePreset()` and the pipelines the preset composed from them. */
export interface BulkCheck extends PresetBulkOptions {
  modules: readonly { use: string; config?: unknown }[];
  pipelines: Record<string, readonly PresetEntry[]>;
}

/**
 * The `checkPreset()` rules of the `bulk` feature on the preset's part of the pipeline list: the pipelines derived from it
 * run in a lane of the queue, where there is one, and the queue retries longer than the bulk module. An entry without
 * routes, an action whose pipeline the preset does not compose or that cannot run for an entry of a job, and a
 * transition that has the name of the delete action are named as warnings: the admin runs such an action from the browser.
 */
export function checkBulk({ pipelines, ...options }: BulkCheck, sink: PresetSink): void {
  const { features, modules } = options;
  if (!features.includes("bulk") || !modules.some((entry) => entry.use === BULK_MODULE)) return;
  const routes = configuredBulkRoutes(modules);
  if (routes.length === 0) {
    sink.warn({ code: "preset/bulk-no-routes", message: `preset: the "${BULK_MODULE}" entry names no routes, so feature "bulk" runs no action as a job`, hint: "set config: presetBulkConfig({ features, collections, collectionsUi, modules }) (#kestrel/pipelines) on the entry, or build the list with presetModuleConfig()" });
    return;
  }
  for (const [collection, definition] of Object.entries(definitionsOf(options))) {
    if (!Object.hasOwn(definition.transitions, BULK_DELETE_ACTION)) continue;
    sink.warn({ code: "preset/bulk-action-name", message: `preset: transition "${BULK_DELETE_ACTION}" of "${collection}" has the name of the action that deletes entries, so it runs from the browser and not as a job`, hint: "give the transition another name" });
  }
  const started = new Set(Object.values(pipelines).flatMap((steps) => startedBy(steps)));
  const wanted = routes.filter((route) => started.has(route.pipeline));
  const composed = wanted.filter((route) => Object.hasOwn(pipelines, route.source));
  for (const route of wanted) {
    if (composed.includes(route)) continue;
    sink.warn({ code: "preset/bulk-source-missing", pipeline: route.pipeline, message: `preset: feature "bulk" derives "${route.pipeline}" from pipeline "${route.source}", which the preset does not compose, so that action does not run as a job unless pipelines/index.ts defines it`, hint: `define "${route.source}" in pipelines/index.ts, or exclude the pipelines that start "${route.pipeline}"` });
  }
  const derived = deriveBulkPipelines(Object.entries(pipelines).map(([name, steps]): PipelineDefinition => ({ name, steps })), composed, { describe: describeRequestBound });
  for (const refused of derived.refused) sink.warn(notDerivable(refused));
  checkQueue(modules, derived.pipelines, sink);
}
