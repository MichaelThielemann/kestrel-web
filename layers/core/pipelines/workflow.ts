import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import type { ContentModel } from '@michaelthielemann/kestrel-contracts/content'
import type { WorkflowDefinition } from '@michaelthielemann/kestrel-contracts/workflow'
import { expandDefinitions, expandWorkflows } from '@michaelthielemann/kestrel-workflow-default/definitions'
import type { WorkflowConfigInput } from '@michaelthielemann/kestrel-workflow-default/definitions'
import {
  BUILTIN_WORKFLOW_STATES,
  BUILTIN_WORKFLOW_TRANSITIONS,
  resolveWorkflow,
  WORKFLOW_LABEL_LANGUAGES,
} from '../collections-ui/workflow'
import type { WorkflowUi } from '../collections-ui/workflow'
import type { Workflow } from '../app/types/kestrel'
import { collectionNames, isGenericCollection, uncapitalize } from './collections'
import { normalised } from './derived-consistency'
import type { CollectionModel } from './collections'
import { anonymousHolds } from './field-grants'
import { isRecord, parsedConfigOf } from './module-config'

export const WORKFLOW_MODULE = '@michaelthielemann/kestrel-workflow-default'
/** The event the due-schedule cron raises once per schedule. */
export const WORKFLOW_DUE_EVENT = 'workflow.due'
/** The event the same cron raises once per schedule that was not run, for the message to the person who planned it. */
export const WORKFLOW_MISSED_EVENT = 'workflow.missed'
export const EMIT_DUE_PIPELINE = 'emitDueTransitions'
export const WORKFLOW_REASSIGN_PIPELINE = 'reassignWorkflowActor'
export const WORKFLOW_REASSIGN_RETRY_PIPELINE = 'retryReassignWorkflowActor'

const TRANSITION_NAME = /^[a-z][A-Za-z0-9]*$/

export interface WorkflowPipelineNames {
  status: string
  history: string
  runScheduled: string
  /** Tells the person who planned a step that it was not run; composed with the `inbox` feature. */
  missed: string
}

export interface TransitionPipelineNames {
  run: string
  schedule: string
  unschedule: string
}

function capitalize(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** The pipelines of a collection's workflow that are not tied to one transition. */
export function workflowPipelineNames(collection: string): WorkflowPipelineNames {
  const { singular } = collectionNames(collection)
  const lower = uncapitalize(singular)
  return {
    status: `${lower}Workflow`,
    history: `${lower}WorkflowHistory`,
    runScheduled: `runScheduled${singular}Transition`,
    missed: `inbox${singular}Missed`,
  }
}

/** The pipelines that run, plan and unplan one transition of a collection. */
export function transitionPipelineNames(collection: string, transition: string): TransitionPipelineNames {
  const { singular } = collectionNames(collection)
  const suffix = `${singular}${capitalize(transition)}`
  return {
    run: `transition${suffix}`,
    schedule: `scheduleTransition${suffix}`,
    unschedule: `unscheduleTransition${suffix}`,
  }
}

/** One entry of the `workflow` option of `presetModuleConfig()`: a template name or a definition; `false` leaves the collection out. */
export type WorkflowEntry = WorkflowConfigInput['collections'][string] | false

type DefinitionEntry = Exclude<WorkflowConfigInput['collections'][string], string>

function defaultTransitions(collection: string, workflow: Workflow): NonNullable<DefinitionEntry['transitions']> {
  const publish = `${collection}.publish`
  const write = `${collection}.write`
  const { live, draft, done } = workflow
  return {
    publish: {
      from: done === undefined ? [draft] : [draft, done],
      to: live,
      permission: publish,
      when: ['complete'],
      schedulable: true,
    },
    unpublish: { from: live, to: draft, permission: publish, schedulable: true },
    ...(done === undefined
      ? {}
      : { finish: { from: draft, to: done, permission: write }, reopen: { from: done, to: draft, permission: write } }),
  }
}

/** The definition a collection gets without an entry of its own: the `default` template when its status values are the standard ones, else the same transitions over its own values. */
export function defaultWorkflowEntry(collection: string, workflow: Workflow): Exclude<WorkflowEntry, false> {
  const standard =
    workflow.field === 'status' &&
    workflow.live === 'published' &&
    workflow.draft === 'draft' &&
    (workflow.done === undefined || workflow.done === 'finished')
  if (standard) return 'default'
  return {
    field: workflow.field,
    live: workflow.live,
    initial: workflow.draft,
    transitions: defaultTransitions(collection, workflow),
  }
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
  const entries: Record<string, Exclude<WorkflowEntry, false>> = {}
  for (const [name, model] of Object.entries(types)) {
    if (!isGenericCollection(name) || model.kind !== 'multi') continue
    const given = option !== undefined && Object.hasOwn(option, name) ? option[name] : undefined
    if (given === false) continue
    if (given !== undefined) {
      entries[name] = given
      continue
    }
    const workflow = resolveWorkflow(name, model, collectionsUi?.[name])
    if (workflow !== undefined) entries[name] = defaultWorkflowEntry(name, workflow)
  }
  for (const name of Object.keys(option ?? {})) {
    const model = types[name]
    if (model === undefined || !isGenericCollection(name) || model.kind !== 'multi') {
      throw new Error(
        `presetModuleConfig: workflow names "${name}", which is not a multi collection of the model – only multi collections can have a workflow`,
      )
    }
  }
  return entries
}

/**
 * The workflow entries of the collections that keep working copies whose live state is locked, with the lock taken
 * off: an apply is the only write to a live locale, and it must pass the workflow guard like every other write.
 */
export function unlockedLiveStates(
  entries: Readonly<Record<string, Exclude<WorkflowEntry, false>>>,
  definitions: WorkflowDefinitions,
  copies: readonly string[],
): Record<string, Exclude<WorkflowEntry, false>> {
  const changed: Record<string, Exclude<WorkflowEntry, false>> = {}
  for (const name of copies) {
    const definition = definitions[name]
    const entry = entries[name]
    if (definition === undefined || entry === undefined) continue
    const live = liveStateOf(definition)
    if (definition.states[live]?.locked !== true) continue
    const given: DefinitionEntry = typeof entry === 'string' ? { template: entry } : entry
    changed[name] = { ...given, states: { ...given.states, [live]: { locked: false } } }
  }
  return changed
}

export type WorkflowDefinitions = Readonly<Record<string, WorkflowDefinition>>

export type ResolvedWorkflow = { definitions: WorkflowDefinitions } | { problem: string }

function collectionsOf(
  modules: readonly { use: string; config?: unknown }[],
): WorkflowConfigInput['collections'] | undefined {
  const entry = modules.find((candidate) => candidate.use === WORKFLOW_MODULE)
  if (entry === undefined) return undefined
  const config: unknown = effectiveModuleConfig(entry)
  const collections = isRecord(config) ? config.collections : undefined
  return isRecord(collections) ? boundaryCast<WorkflowConfigInput['collections']>(collections, 'json') : {}
}

/**
 * The expanded definitions of the workflow module entry in `modules` against the content `types`, the same value the
 * module's `definitions()` returns once booted. `undefined` without an entry; a definition the module refuses is `{ problem }`.
 */
export function resolveWorkflowDefinitions(
  modules: readonly { use: string; config?: unknown }[],
  types: Readonly<Record<string, { kind: string; fields: Record<string, unknown> }>>,
): ResolvedWorkflow | undefined {
  const collections = collectionsOf(modules)
  if (collections === undefined) return undefined
  const model = boundaryCast<ContentModel>(
    {
      types: Object.fromEntries(
        Object.entries(types).map(([name, type]) => [name, { kind: type.kind, fields: type.fields }]),
      ),
    },
    'json',
  )
  try {
    return { definitions: expandDefinitions({ collections }, model) }
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * What applying a working copy of `collection` needs: the one permission every transition into the live state
 * requires, and whether each of them carries a `notBy` condition (a person who saved into the copy may not apply it).
 * `undefined` without a workflow definition for the collection; `{ problem }` when the transitions into the live
 * state disagree about the permission, or the definitions do not expand.
 */
export function liveWriteRule(
  modules: readonly { use: string; config?: unknown }[],
  types: Readonly<Record<string, { kind: string; fields: Record<string, unknown> }>>,
  collection: string,
): { permission: string; distinctEditor: boolean } | { problem: string } | undefined {
  const collections = collectionsOf(modules)
  if (collections === undefined || !Object.hasOwn(collections, collection)) return undefined
  const model = boundaryCast<ContentModel>(
    {
      types: Object.fromEntries(
        Object.entries(types).map(([name, type]) => [name, { kind: type.kind, fields: type.fields }]),
      ),
    },
    'json',
  )
  try {
    const expanded = expandWorkflows({ collections }, model)[collection]
    if (expanded === undefined) return undefined
    const live = liveStateOf(expanded.definition)
    const into = Object.entries(expanded.definition.transitions).filter(([, transition]) => transition.to === live)
    const permissions = [...new Set(into.map(([, transition]) => transition.permission))]
    if (permissions.length !== 1 || permissions[0] === undefined) {
      return {
        problem: `the transitions into "${live}" need ${permissions.length === 0 ? 'no permission' : `different permissions (${permissions.join(', ')})`}`,
      }
    }
    const distinctEditor = into.every(([name]) =>
      (expanded.when[name] ?? []).some((condition) => typeof condition === 'object' && 'notBy' in condition),
    )
    return { permission: permissions[0], distinctEditor }
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) }
  }
}

/** Whether the workflow of `collection` locks its live state, which no content write passes, an apply of a working copy included. */
export function liveStateLocked(
  modules: readonly { use: string; config?: unknown }[],
  types: Readonly<Record<string, { kind: string; fields: Record<string, unknown> }>>,
  collection: string,
): boolean {
  const resolved = resolveWorkflowDefinitions(modules, types)
  if (resolved === undefined || 'problem' in resolved) return false
  const definition = resolved.definitions[collection]
  return definition !== undefined && definition.states[liveStateOf(definition)]?.locked === true
}

/** The state a definition counts as live: exactly one. */
export function liveStateOf(definition: WorkflowDefinition): string {
  return Object.entries(definition.states).find(([, state]) => state.live)?.[0] ?? ''
}

/** The `{ field, live }` pairs of the collections that have a definition, as delivery-static and the live filters read them. */
export function workflowLiveValues(definitions: WorkflowDefinitions): Record<string, { field: string; live: string }> {
  return Object.fromEntries(
    Object.entries(definitions).map(([name, definition]) => [
      name,
      { field: definition.field, live: liveStateOf(definition) },
    ]),
  )
}

const CONTENT_MODULE = '@michaelthielemann/kestrel-content-default'
const DELIVERY_MODULE = '@michaelthielemann/kestrel-delivery-static'
const SITE_MODULE = '@michaelthielemann/kestrel-site-default'

function recordOf(
  modules: readonly { use: string; config?: unknown }[],
  use: string,
  key: string,
): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === use)
  const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry)
  const value = isRecord(config) ? config[key] : undefined
  return isRecord(value) ? value : {}
}

function typesOf(modules: readonly { use: string; config?: unknown }[], use: string): Record<string, unknown> {
  return recordOf(modules, use, 'types')
}

function localizedStatus(model: CollectionModel | undefined, field: string): boolean {
  const definition = model?.fields[field]
  return typeof definition === 'object' && definition !== null && Reflect.get(definition, 'localized') === true
}

/**
 * The places a hand-written module entry has to agree with the workflow about what is live: the `statusField` and
 * `publishedValue` of a delivery-static type, and the `completeWhen` of a content-default type whose status is localized.
 */
export function workflowConsistencyFindings(
  modules: readonly { use: string; config?: unknown }[],
  definitions: WorkflowDefinitions,
  collections: Readonly<Record<string, CollectionModel>>,
): WorkflowFinding[] {
  const findings: WorkflowFinding[] = []
  const delivery = typesOf(modules, DELIVERY_MODULE)
  const content = typesOf(modules, CONTENT_MODULE)
  for (const [collection, { field, live }] of Object.entries(workflowLiveValues(definitions))) {
    const routed = delivery[collection]
    if (isRecord(routed) && (routed.statusField !== field || routed.publishedValue !== live)) {
      findings.push({
        code: 'preset/workflow-delivery-differs',
        message: `preset: delivery-static type "${collection}" has statusField ${JSON.stringify(routed.statusField)} and publishedValue ${JSON.stringify(routed.publishedValue)}, but the workflow of "${collection}" makes "${live}" of "${field}" live – set statusField: ${JSON.stringify(field)} and publishedValue: ${JSON.stringify(live)} (presetModuleConfig() does)`,
      })
    }
    const stored = content[collection]
    if (!isRecord(stored)) continue
    const expected = localizedStatus(collections[collection], field) ? { field, equals: live } : undefined
    const written = stored.completeWhen
    if (JSON.stringify(written) !== JSON.stringify(expected)) {
      findings.push({
        code: 'preset/workflow-complete-when-differs',
        message: `preset: content-default type "${collection}" has completeWhen ${JSON.stringify(written) ?? 'unset'}, but the workflow of "${collection}" needs ${JSON.stringify(expected) ?? 'none'} – a translation counts as complete when it is in the live state of "${field}" (presetModuleConfig() sets it)`,
      })
    }
  }
  return findings
}

const OFFLINE_CONSEQUENCE = 'entries in another state go offline with the first start of a new build'

/**
 * The delivery-static types and site-default routes of the collections without a workflow definition that take another
 * state as live than `collectionsUi` and the status field declare. A delivery setting that is left out counts as the
 * module's default, and a route without a condition on the status field is accepted where that default is declared.
 */
export function deliveryLiveFindings(
  modules: readonly { use: string; config?: unknown }[],
  definitions: WorkflowDefinitions,
  collections: Readonly<Record<string, CollectionModel>>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
): WorkflowFinding[] {
  const findings: WorkflowFinding[] = []
  const declared = (collection: string): { field: string; live: string } | undefined => {
    const model = collections[collection]
    return Object.hasOwn(definitions, collection) || model === undefined
      ? undefined
      : resolveWorkflow(collection, model, collectionsUi?.[collection])
  }
  for (const [collection, routed] of Object.entries(typesOf(modules, DELIVERY_MODULE))) {
    const workflow = declared(collection)
    if (workflow === undefined || !isRecord(routed)) continue
    const field = routed.statusField ?? 'status'
    const live = routed.publishedValue ?? 'published'
    if (field === workflow.field && live === workflow.live) continue
    findings.push({
      code: 'preset/delivery-live-differs',
      message: `preset: delivery-static type "${collection}" takes ${JSON.stringify(live)} of ${JSON.stringify(field)} as live, but "${collection}" is live in "${workflow.live}" of "${workflow.field}" – set statusField: ${JSON.stringify(workflow.field)} and publishedValue: ${JSON.stringify(workflow.live)} (presetModuleConfig() does); ${OFFLINE_CONSEQUENCE}`,
    })
  }
  for (const [collection, route] of Object.entries(recordOf(modules, SITE_MODULE, 'routes'))) {
    const workflow = declared(collection)
    if (workflow === undefined || !isRecord(route)) continue
    const condition = isRecord(route.liveWhen) ? route.liveWhen[workflow.field] : undefined
    if (
      condition === undefined
        ? workflow.field === 'status' && workflow.live === 'published'
        : normalised(condition) === normalised(workflow.live)
    )
      continue
    findings.push({
      code: 'preset/route-live-state-differs',
      message: `preset: site-default route "${collection}" has liveWhen ${JSON.stringify(route.liveWhen) ?? 'unset'}, but "${collection}" is live in "${workflow.live}" of "${workflow.field}" – set liveWhen: { ${JSON.stringify(workflow.field)}: ${JSON.stringify(workflow.live)} } on the route (presetModuleConfig() does); delivery publishes that state, and ${OFFLINE_CONSEQUENCE}`,
    })
  }
  return findings
}

export interface WorkflowFinding {
  code: string
  message: string
}

function hasText(label: unknown): boolean {
  return (
    isRecord(label) &&
    WORKFLOW_LABEL_LANGUAGES.every((language) => typeof label[language] === 'string' && label[language] !== '')
  )
}

function labelFindings(
  collection: string,
  definition: WorkflowDefinition,
  ui: WorkflowUi | undefined,
): WorkflowFinding[] {
  const findings: WorkflowFinding[] = []
  const where = `collectionsUi["${collection}"].workflowLabels`
  const languages = WORKFLOW_LABEL_LANGUAGES.map((language) => `"${language}"`).join(' and ')
  const needs = (kind: 'states' | 'transitions', name: string, builtin: readonly string[]): void => {
    const label: unknown = ui?.workflowLabels?.[kind]?.[name]
    if (label === undefined && builtin.includes(name)) return
    if (hasText(label)) return
    const reason = label === undefined ? 'the admin has no built-in text for it' : `it must be a text in ${languages}`
    findings.push({
      code: 'preset/workflow-label',
      message: `preset: ${where}.${kind}["${name}"] is missing for "${collection}" – ${reason}; give it as { de: "…", en: "…" }`,
    })
  }
  for (const state of Object.keys(definition.states)) needs('states', state, BUILTIN_WORKFLOW_STATES)
  for (const transition of Object.keys(definition.transitions))
    needs('transitions', transition, BUILTIN_WORKFLOW_TRANSITIONS)
  return findings
}

function uiFindings(
  collection: string,
  definition: WorkflowDefinition,
  model: CollectionModel,
  ui: WorkflowUi | undefined,
): WorkflowFinding[] {
  const live = liveStateOf(definition)
  const workflow = resolveWorkflow(collection, model, ui)
  if (workflow !== undefined && workflow.field === definition.field && workflow.live === live) return []
  const own =
    ui?.workflow === undefined
      ? ''
      : ` (collectionsUi["${collection}"].workflow names field "${ui.workflow.field}" and live "${ui.workflow.live}")`
  return [
    {
      code: 'preset/workflow-ui-mismatch',
      message: `preset: the workflow of "${collection}" keeps its state in field "${definition.field}" and goes live in "${live}"${own}, but the live filters of delivery, revisions and the admin read it from collectionsUi["${collection}"].workflow – set it to { field: "${definition.field}", live: "${live}", draft: "${definition.initial}" }`,
    },
  ]
}

/** Every reason the definitions cannot go with the content model and `collectionsUi`; the ones that make `definePreset()` throw. */
export function workflowProblems(
  definitions: WorkflowDefinitions,
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
): WorkflowFinding[] {
  const findings: WorkflowFinding[] = []
  for (const [collection, definition] of Object.entries(definitions)) {
    const model = types[collection]
    if (model === undefined) continue
    const ui = collectionsUi?.[collection]
    for (const transition of Object.keys(definition.transitions)) {
      if (!TRANSITION_NAME.test(transition)) {
        findings.push({
          code: 'preset/workflow-transition-name',
          message: `preset: transition "${transition}" of "${collection}" must match ${TRANSITION_NAME} – it names the route and the pipelines of the transition`,
        })
      }
    }
    if (Object.hasOwn(model, 'completeWhen')) {
      findings.push({
        code: 'preset/workflow-complete-when',
        message: `preset: collection "${collection}" has its own completeWhen, which the workflow sets itself on the live state – remove it from the content type, or exclude "${collection}" from the workflow (workflow: { ${collection}: false })`,
      })
    }
    findings.push(...labelFindings(collection, definition, ui), ...uiFindings(collection, definition, model, ui))
  }
  return findings
}

/** The permissions of the transitions that no configured role of `authz-roles` holds. */
export function unheldPermissions(
  modules: readonly { use: string; config?: unknown }[],
  definitions: WorkflowDefinitions,
): { collection: string; transition: string; permission: string }[] {
  const config = parsedConfigOf(modules, '@michaelthielemann/kestrel-authz-roles')
  const roles = config?.parsed === undefined ? undefined : config.parsed.roles
  if (!isRecord(roles)) return []
  const lists = Object.values(roles).map((list): string[] =>
    Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === 'string') : [],
  )
  return Object.entries(definitions).flatMap(([collection, definition]) =>
    Object.entries(definition.transitions)
      .filter(([, transition]) => !lists.some((list) => anonymousHolds(list, transition.permission)))
      .map(([name, transition]) => ({ collection, transition: name, permission: transition.permission })),
  )
}
