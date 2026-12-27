import { parseStepArgument } from '@michaelthielemann/kestrel-contracts/helpers/step-argument'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import type { PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { isGenericCollection, publicCollectionSteps } from '../../pipelines/collections'
import type { CollectionModel } from '../../pipelines/collections'
import { resolveWorkflow, type WorkflowUi } from '../../collections-ui/workflow'
import { moduleConfigForStep, type ConfigEntry, type ModulesByUse } from './modules'

export interface PipelineShape {
  name: string
  steps: readonly PipelineEntry<string>[]
}

export interface StatusFilterProblem {
  collection: string
  pipeline: string
  expected: string
  actual: string
  /** Set on a read of a pipeline the preset does not compose; absent on the preset's own problems. */
  own?: true
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function contentCollections(config: unknown): Record<string, CollectionModel> {
  if (!isRecord(config) || !isRecord(config.types)) return {}
  const collections: Record<string, CollectionModel> = {}
  for (const [name, type] of Object.entries(config.types)) {
    if (!isRecord(type) || !isRecord(type.fields)) continue
    collections[name] = { kind: type.kind === 'single' ? 'single' : 'multi', fields: type.fields }
  }
  return collections
}

function coveredByLiveWhen(
  config: unknown,
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi>,
): ReadonlySet<string> {
  const liveWhen = isRecord(config) && isRecord(config.liveWhen) ? config.liveWhen : {}
  const covered = new Set<string>()
  for (const [name, model] of Object.entries(collections)) {
    const workflow = resolveWorkflow(name, model, collectionsUi[name])
    const conditions = liveWhen[name]
    if (workflow !== undefined && isRecord(conditions) && conditions[workflow.field] === workflow.live)
      covered.add(name)
  }
  return covered
}

const LIST_ARGUMENTS = ['sortable', 'filter']

function withoutListArguments(step: string, model: CollectionModel): string {
  const [base = step, query] = step.split('?', 2)
  if (query === undefined) return step
  const kept = query.split('&').filter((part) => {
    const key = decodeURIComponent(part.split('=', 1)[0] ?? '')
    return !LIST_ARGUMENTS.includes(key) || Object.hasOwn(model.fields, key)
  })
  return kept.length === 0 ? base : `${base}?${kept.join('&')}`
}

const RESOLVE_STEPS = new Set(['site.resolve', 'site.resolveLinks'])
const READ_STEPS = new Set(['content.list', 'content.get'])
const SIGNED_IN_STEP = 'authn.requireUser'

interface StepScan {
  stepNames: ReadonlySet<string>
  skip?: (collection: string, step: string, index: number) => boolean
  own?: true
}

function unfilteredStepProblems(
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi>,
  pipeline: string,
  steps: readonly string[],
  scan: StepScan,
): StatusFilterProblem[] {
  const signedIn = steps.indexOf(SIGNED_IN_STEP)
  const problems: StatusFilterProblem[] = []
  for (const [index, step] of steps.entries()) {
    if (signedIn !== -1 && index > signedIn) break
    const [base = step, query = ''] = step.split('?', 2)
    const separator = base.indexOf(':')
    if (separator === -1 || !scan.stepNames.has(base.slice(0, separator))) continue
    const collection = base.slice(separator + 1)
    const model = collections[collection]
    if (model === undefined || !isGenericCollection(collection)) continue
    const workflow = resolveWorkflow(collection, model, collectionsUi[collection])
    if (workflow === undefined) continue
    if (scan.skip?.(collection, step, index) === true) continue
    if (parseStepArgument(step.slice(separator + 1)).raw[workflow.field] === workflow.live) continue
    const params = new URLSearchParams(query)
    params.set(workflow.field, workflow.live)
    problems.push({
      collection,
      pipeline,
      expected: `${base}?${params.toString()}`,
      actual: step,
      ...(scan.own === true ? { own: true as const } : {}),
    })
  }
  return problems
}

function stepBase(step: string): string {
  return step.split('?', 1)[0] ?? step
}

function isPresetComparedStep(
  presetBases: ReadonlySet<string>,
  steps: readonly string[],
  step: string,
  index: number,
): boolean {
  const base = stepBase(step)
  return presetBases.has(base) && steps.findIndex((other) => stepBase(other) === base) === index
}

/**
 * The public reads that do not filter on the workflow status the collection UI declares: the list and
 * read pipelines the preset builds for each generic collection, and every `site.resolve` or
 * `site.resolveLinks` step on such a collection that does not run behind `authn.requireUser`. The list step may
 * carry the `sortable` and `filter` arguments, which restrict the sort and what a request may filter on, not the rows, unless the collection has a field of that name.
 *
 * With `httpPipelines`, the names of the pipelines an HTTP trigger reaches, every other `content.list` and `content.get` step on such a
 * collection in those pipelines is checked the same way and reported with `own: true`, unless the pipeline runs it behind
 * `authn.requireUser` or the collection's `unfilteredPipelines` names the pipeline. A step the preset check compares is left to that check.
 * A collection in `liveWhenCovered` is left out: content-default checks its reads itself.
 */
export function statusFilterProblems(
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi>,
  pipelines: readonly PipelineShape[],
  httpPipelines?: readonly string[],
  liveWhenCovered: ReadonlySet<string> = new Set(),
): StatusFilterProblem[] {
  const byName = new Map(pipelines.map((pipeline) => [pipeline.name, pipelineSteps(pipeline.steps)]))
  const problems: StatusFilterProblem[] = []
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name)) continue
    for (const expected of publicCollectionSteps(name, model, collectionsUi[name])) {
      const steps = byName.get(expected.pipeline)
      if (steps === undefined) continue
      const actual = steps.find((step) => step === expected.base || step.startsWith(`${expected.base}?`))
      if (actual === undefined) continue
      if ((expected.base.startsWith('content.list:') ? withoutListArguments(actual, model) : actual) === expected.step)
        continue
      problems.push({ collection: name, pipeline: expected.pipeline, expected: expected.step, actual })
    }
  }
  for (const [pipeline, steps] of byName)
    problems.push(...unfilteredStepProblems(collections, collectionsUi, pipeline, steps, { stepNames: RESOLVE_STEPS }))
  if (httpPipelines === undefined) return problems
  const presetBases = presetBasesByPipeline(collections, collectionsUi)
  for (const pipeline of httpPipelines) {
    const steps = byName.get(pipeline)
    if (steps === undefined) continue
    const bases = presetBases.get(pipeline) ?? new Set<string>()
    problems.push(
      ...unfilteredStepProblems(collections, collectionsUi, pipeline, steps, {
        stepNames: READ_STEPS,
        own: true,
        skip: (collection, step, index) =>
          liveWhenCovered.has(collection) ||
          collectionsUi[collection]?.unfilteredPipelines?.includes(pipeline) === true ||
          isPresetComparedStep(bases, steps, step, index),
      }),
    )
  }
  return problems
}

function presetBasesByPipeline(
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi>,
): Map<string, Set<string>> {
  const bases = new Map<string, Set<string>>()
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name)) continue
    for (const expected of publicCollectionSteps(name, model, collectionsUi[name])) {
      const known = bases.get(expected.pipeline) ?? new Set<string>()
      known.add(expected.base)
      bases.set(expected.pipeline, known)
    }
  }
  return bases
}

function presetFailure(problems: readonly StatusFilterProblem[]): string[] {
  if (problems.length === 0) return []
  return [
    'collections-ui: the public read pipelines do not filter on the declared workflow status',
    ...problems.map(
      (problem) =>
        `  ${problem.collection}: pipeline "${problem.pipeline}" runs "${problem.actual}" but the declared workflow needs "${problem.expected}"`,
    ),
    '  fix: pass the same map to the preset – definePreset({ modules, features, collections, collectionsUi })',
  ]
}

function ownFailure(problems: readonly StatusFilterProblem[]): string[] {
  if (problems.length === 0) return []
  return [
    'collections-ui: pipelines of your own read content without the workflow status filter, so a caller without a session would receive drafts',
    ...problems.map(
      (problem) =>
        `  ${problem.collection}: pipeline "${problem.pipeline}" runs "${problem.actual}" – the declared workflow needs "${problem.expected}"`,
    ),
    "  fix: put the filter in the step argument, run authn.requireUser before the step, or – to read unfiltered on purpose – name the pipeline in `unfilteredPipelines` of the collection's entry in shared/collections-ui.ts (the entry needs label.singular and label.plural)",
  ]
}

/** The boot error for every public read that does not filter on the workflow status: the preset's own read pipelines first, then the reads of your own pipelines that an HTTP trigger reaches. */
export function statusFilterFailure(problems: readonly StatusFilterProblem[]): string | undefined {
  const lines = [
    ...presetFailure(problems.filter((problem) => problem.own !== true)),
    ...ownFailure(problems.filter((problem) => problem.own === true)),
  ]
  return lines.length === 0 ? undefined : lines.join('\n')
}

/** The warning for each name in an `unfilteredPipelines` list that no HTTP trigger reaches, which silences nothing; collections in `liveWhenCovered` are left to content-default, which warns itself. */
export function unknownUnfilteredPipelines(
  collectionsUi: Record<string, WorkflowUi>,
  httpPipelines: readonly string[],
  liveWhenCovered: ReadonlySet<string> = new Set(),
): string | undefined {
  const reached = new Set(httpPipelines)
  const lines = Object.entries(collectionsUi)
    .filter(([collection]) => !liveWhenCovered.has(collection))
    .flatMap(([collection, ui]) =>
      (ui.unfilteredPipelines ?? [])
        .filter((pipeline) => !reached.has(pipeline))
        .map((pipeline) => `  ${collection}: unfilteredPipelines names "${pipeline}", which no HTTP trigger reaches`),
    )
  if (lines.length === 0) return undefined
  return [
    'collections-ui: unfilteredPipelines names pipelines that are not reachable over HTTP, so the entries have no effect',
    ...lines,
  ].join('\n')
}

export interface ProjectStatusFilter {
  failure?: string
  warning?: string
}

/**
 * The status-filter report of a project whose `content.list` step `contentOwner` provides: `failure` for the public reads
 * that do not filter as declared, the preset's and those of the project's own pipelines an HTTP trigger reaches, and
 * `warning` for `unfilteredPipelines` names no HTTP trigger reaches.
 */
export function projectStatusFilter(
  modules: ModulesByUse,
  configModules: readonly ConfigEntry[],
  contentOwner: string | undefined,
  collectionsUi: Record<string, WorkflowUi>,
  pipelines: readonly PipelineShape[],
  httpPipelines: readonly string[],
): ProjectStatusFilter {
  const content = moduleConfigForStep(modules, configModules, contentOwner)
  const shapes = pipelines.map((pipeline) => ({ name: pipeline.name, steps: pipeline.steps }))
  const collections = contentCollections(content)
  const covered = coveredByLiveWhen(content, collections, collectionsUi)
  const failure = statusFilterFailure(statusFilterProblems(collections, collectionsUi, shapes, httpPipelines, covered))
  const warning = unknownUnfilteredPipelines(collectionsUi, httpPipelines, covered)
  return { ...(failure === undefined ? {} : { failure }), ...(warning === undefined ? {} : { warning }) }
}
