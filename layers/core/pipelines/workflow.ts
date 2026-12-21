import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { ContentModel } from "@michaelthielemann/kestrel-contracts/content";
import type { WorkflowDefinition } from "@michaelthielemann/kestrel-contracts/workflow";
import { expandDefinitions } from "@michaelthielemann/kestrel-workflow-default/definitions";
import type { WorkflowConfigInput } from "@michaelthielemann/kestrel-workflow-default/definitions";
import { BUILTIN_WORKFLOW_STATES, BUILTIN_WORKFLOW_TRANSITIONS, resolveWorkflow, WORKFLOW_LABEL_LANGUAGES } from "../collections-ui/workflow";
import type { WorkflowUi } from "../collections-ui/workflow";
import type { Workflow } from "../app/types/kestrel";
import { collectionNames, isGenericCollection, uncapitalize } from "./collections";
import type { CollectionModel } from "./collections";
import { anonymousHolds } from "./field-grants";
import { isRecord, parsedConfigOf } from "./module-config";

export const WORKFLOW_MODULE = "@michaelthielemann/kestrel-workflow-default";
/** The event the due-schedule cron raises once per schedule. */
export const WORKFLOW_DUE_EVENT = "workflow.due";
export const EMIT_DUE_PIPELINE = "emitDueTransitions";
export const WORKFLOW_REASSIGN_PIPELINE = "reassignWorkflowActor";
export const WORKFLOW_REASSIGN_RETRY_PIPELINE = "retryReassignWorkflowActor";

const TRANSITION_NAME = /^[a-z][A-Za-z0-9]*$/;

export interface WorkflowPipelineNames {
  status: string;
  history: string;
  runScheduled: string;
}

export interface TransitionPipelineNames {
  run: string;
  schedule: string;
  unschedule: string;
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The pipelines of a collection's workflow that are not tied to one transition. */
export function workflowPipelineNames(collection: string): WorkflowPipelineNames {
  const { singular } = collectionNames(collection);
  const lower = uncapitalize(singular);
  return { status: `${lower}Workflow`, history: `${lower}WorkflowHistory`, runScheduled: `runScheduled${singular}Transition` };
}

/** The pipelines that run, plan and unplan one transition of a collection. */
export function transitionPipelineNames(collection: string, transition: string): TransitionPipelineNames {
  const { singular } = collectionNames(collection);
  const suffix = `${singular}${capitalize(transition)}`;
  return { run: `transition${suffix}`, schedule: `scheduleTransition${suffix}`, unschedule: `unscheduleTransition${suffix}` };
}

/** One entry of the `workflow` option of `presetModuleConfig()`: a template name or a definition; `false` leaves the collection out. */
export type WorkflowEntry = WorkflowConfigInput["collections"][string] | false;

type DefinitionEntry = Exclude<WorkflowConfigInput["collections"][string], string>;

function defaultTransitions(collection: string, workflow: Workflow): NonNullable<DefinitionEntry["transitions"]> {
  const publish = `${collection}.publish`;
  const write = `${collection}.write`;
  const { live, draft, done } = workflow;
  return {
    publish: { from: done === undefined ? [draft] : [draft, done], to: live, permission: publish, when: ["complete"], schedulable: true },
    unpublish: { from: live, to: draft, permission: publish, schedulable: true },
    ...(done === undefined ? {} : { finish: { from: draft, to: done, permission: write }, reopen: { from: done, to: draft, permission: write } }),
  };
}

/** The definition a collection gets without an entry of its own: the `default` template when its status values are the standard ones, else the same transitions over its own values. */
export function defaultWorkflowEntry(collection: string, workflow: Workflow): Exclude<WorkflowEntry, false> {
  const standard = workflow.field === "status" && workflow.live === "published" && workflow.draft === "draft" && (workflow.done === undefined || workflow.done === "finished");
  if (standard) return "default";
  return { field: workflow.field, live: workflow.live, initial: workflow.draft, transitions: defaultTransitions(collection, workflow) };
}

/**
 * The `collections` of the workflow module entry: every generic multi collection with a status workflow gets the default
 * definition unless `option` names it, and `false` leaves it out. An `option` key that is no such collection throws.
 */
export function workflowCollections(
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
  option: Readonly<Record<string, WorkflowEntry>> | undefined,
): Record<string, Exclude<WorkflowEntry, false>> {
  const entries: Record<string, Exclude<WorkflowEntry, false>> = {};
  for (const [name, model] of Object.entries(types)) {
    if (!isGenericCollection(name) || model.kind !== "multi") continue;
    const given = option !== undefined && Object.hasOwn(option, name) ? option[name] : undefined;
    if (given === false) continue;
    if (given !== undefined) {
      entries[name] = given;
      continue;
    }
    const workflow = resolveWorkflow(name, model, collectionsUi?.[name]);
    if (workflow !== undefined) entries[name] = defaultWorkflowEntry(name, workflow);
  }
  for (const name of Object.keys(option ?? {})) {
    const model = types[name];
    if (model === undefined || !isGenericCollection(name) || model.kind !== "multi") {
      throw new Error(`presetModuleConfig: workflow names "${name}", which is not a multi collection of the model – only multi collections can have a workflow`);
    }
  }
  return entries;
}

export type WorkflowDefinitions = Readonly<Record<string, WorkflowDefinition>>;

export type ResolvedWorkflow = { definitions: WorkflowDefinitions } | { problem: string };

function collectionsOf(modules: readonly { use: string; config?: unknown }[]): WorkflowConfigInput["collections"] | undefined {
  const entry = modules.find((candidate) => candidate.use === WORKFLOW_MODULE);
  if (entry === undefined) return undefined;
  const config: unknown = effectiveModuleConfig(entry);
  const collections = isRecord(config) ? config.collections : undefined;
  return isRecord(collections) ? boundaryCast<WorkflowConfigInput["collections"]>(collections, "json") : {};
}

/**
 * The expanded definitions of the workflow module entry in `modules` against the content `types`, the same value the
 * module's `definitions()` returns once booted. `undefined` without an entry; a definition the module refuses is `{ problem }`.
 */
export function resolveWorkflowDefinitions(modules: readonly { use: string; config?: unknown }[], types: Readonly<Record<string, { kind: string; fields: Record<string, unknown> }>>): ResolvedWorkflow | undefined {
  const collections = collectionsOf(modules);
  if (collections === undefined) return undefined;
  const model = boundaryCast<ContentModel>({ types: Object.fromEntries(Object.entries(types).map(([name, type]) => [name, { kind: type.kind, fields: type.fields }])) }, "json");
  try {
    return { definitions: expandDefinitions({ collections }, model) };
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) };
  }
}

/** The state a definition counts as live: exactly one. */
export function liveStateOf(definition: WorkflowDefinition): string {
  return Object.entries(definition.states).find(([, state]) => state.live)?.[0] ?? "";
}

/** The `{ field, live }` pairs of the collections that have a definition, as delivery-static and the live filters read them. */
export function workflowLiveValues(definitions: WorkflowDefinitions): Record<string, { field: string; live: string }> {
  return Object.fromEntries(Object.entries(definitions).map(([name, definition]) => [name, { field: definition.field, live: liveStateOf(definition) }]));
}

export interface WorkflowFinding {
  code: string;
  message: string;
}

function hasText(label: unknown): boolean {
  return isRecord(label) && WORKFLOW_LABEL_LANGUAGES.every((language) => typeof label[language] === "string" && label[language] !== "");
}

function labelFindings(collection: string, definition: WorkflowDefinition, ui: WorkflowUi | undefined): WorkflowFinding[] {
  const findings: WorkflowFinding[] = [];
  const where = `collectionsUi["${collection}"].workflowLabels`;
  const languages = WORKFLOW_LABEL_LANGUAGES.map((language) => `"${language}"`).join(" and ");
  const needs = (kind: "states" | "transitions", name: string, builtin: readonly string[]): void => {
    const label: unknown = ui?.workflowLabels?.[kind]?.[name];
    if (label === undefined && builtin.includes(name)) return;
    if (hasText(label)) return;
    const reason = label === undefined ? "the admin has no built-in text for it" : `it must be a text in ${languages}`;
    findings.push({
      code: "preset/workflow-label",
      message: `preset: ${where}.${kind}["${name}"] is missing for "${collection}" – ${reason}; give it as { de: "…", en: "…" }`,
    });
  };
  for (const state of Object.keys(definition.states)) needs("states", state, BUILTIN_WORKFLOW_STATES);
  for (const transition of Object.keys(definition.transitions)) needs("transitions", transition, BUILTIN_WORKFLOW_TRANSITIONS);
  return findings;
}

function uiFindings(collection: string, definition: WorkflowDefinition, model: CollectionModel, ui: WorkflowUi | undefined): WorkflowFinding[] {
  const live = liveStateOf(definition);
  const workflow = resolveWorkflow(collection, model, ui);
  if (workflow !== undefined && workflow.field === definition.field && workflow.live === live) return [];
  const own = ui?.workflow === undefined ? "" : ` (collectionsUi["${collection}"].workflow names field "${ui.workflow.field}" and live "${ui.workflow.live}")`;
  return [
    {
      code: "preset/workflow-ui-mismatch",
      message: `preset: the workflow of "${collection}" keeps its state in field "${definition.field}" and goes live in "${live}"${own}, but the live filters of delivery, revisions and the admin read it from collectionsUi["${collection}"].workflow – set it to { field: "${definition.field}", live: "${live}", draft: "${definition.initial}" }`,
    },
  ];
}

/** Every reason the definitions cannot go with the content model and `collectionsUi`; the ones that make `definePreset()` throw. */
export function workflowProblems(
  definitions: WorkflowDefinitions,
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
): WorkflowFinding[] {
  const findings: WorkflowFinding[] = [];
  for (const [collection, definition] of Object.entries(definitions)) {
    const model = types[collection];
    if (model === undefined) continue;
    const ui = collectionsUi?.[collection];
    for (const [transition, entry] of Object.entries(definition.transitions)) {
      if (entry.schedulable && entry.comment === "required") {
        findings.push({
          code: "preset/workflow-schedule-comment",
          message: `preset: transition "${transition}" of "${collection}" is schedulable and requires a comment, but a scheduled run has no one to write it – make the comment "optional" or the transition not schedulable`,
        });
      }
      if (!TRANSITION_NAME.test(transition)) {
        findings.push({
          code: "preset/workflow-transition-name",
          message: `preset: transition "${transition}" of "${collection}" must match ${TRANSITION_NAME} – it names the route and the pipelines of the transition`,
        });
      }
    }
    if (Object.hasOwn(model, "completeWhen")) {
      findings.push({
        code: "preset/workflow-complete-when",
        message: `preset: collection "${collection}" has its own completeWhen, which the workflow sets itself on the live state – remove it from the content type, or exclude "${collection}" from the workflow (workflow: { ${collection}: false })`,
      });
    }
    findings.push(...labelFindings(collection, definition, ui), ...uiFindings(collection, definition, model, ui));
  }
  return findings;
}

/** The permissions of the transitions that no configured role of `authz-roles` holds. */
export function unheldPermissions(modules: readonly { use: string; config?: unknown }[], definitions: WorkflowDefinitions): { collection: string; transition: string; permission: string }[] {
  const config = parsedConfigOf(modules, "@michaelthielemann/kestrel-authz-roles");
  const roles = config?.parsed === undefined ? undefined : config.parsed.roles;
  if (!isRecord(roles)) return [];
  const lists = Object.values(roles).map((list): string[] => (Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === "string") : []));
  return Object.entries(definitions).flatMap(([collection, definition]) =>
    Object.entries(definition.transitions)
      .filter(([, transition]) => !lists.some((list) => anonymousHolds(list, transition.permission)))
      .map(([name, transition]) => ({ collection, transition: name, permission: transition.permission })),
  );
}
