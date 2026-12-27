import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import { resolveWorkflow } from '../collections-ui/workflow'
import type { WorkflowUi } from '../collections-ui/workflow'
import type { CollectionModel } from './collections'
import type { PresetEntry } from './compose'
import { addressArguments } from './paths'

const LIVE_WRITE = /^content\.(create|createWithId|update|set):([^?]+)(\?.*)?$/

/** The collection a content write writes; `undefined` for any other step. */
export function liveWriteTarget(step: string): string | undefined {
  return LIVE_WRITE.exec(step)?.[2]
}

/** Whether `step` is the `content.complete` of `collection`, with or without arguments. */
export function isCompleteStep(step: string, collection: string): boolean {
  return step === `content.complete:${collection}` || step.startsWith(`content.complete:${collection}?`)
}

interface ContentModel {
  collections: Readonly<Record<string, CollectionModel>>
  collectionsUi?: Readonly<Record<string, WorkflowUi>> | undefined
  modules: readonly { use: string; config?: unknown }[]
}

/**
 * The `content.complete` step that judges a write of `collection`: the field that holds its state, when it has one, and
 * where the write comes from. An entry of the trash that its public address could not show live comes back offline too.
 */
export function completeStep(
  collection: string,
  origin: 'new' | 'trash' | 'revision' | undefined,
  { collections, collectionsUi, modules }: ContentModel,
): string {
  const model = collections[collection]
  const workflow = model === undefined ? undefined : resolveWorkflow(collection, model, collectionsUi?.[collection])
  const args = [
    ...(workflow === undefined
      ? []
      : [
          `${encodeURIComponent(workflow.field)}=${encodeURIComponent(workflow.live)}`,
          `initial=${encodeURIComponent(workflow.draft)}`,
        ]),
    ...(origin === undefined ? [] : [`origin=${origin}`]),
    ...(origin === 'trash' && workflow !== undefined && model !== undefined
      ? addressArguments(collection, model, modules)
      : []),
  ]
  return `content.complete:${collection}${args.length === 0 ? '' : `?${args.join('&')}`}`
}

function originOf(step: string, steps: readonly string[]): 'new' | 'trash' | 'revision' | undefined {
  const [, verb, collection, query] = LIVE_WRITE.exec(step) ?? []
  if (query?.slice(1).split('&').includes('origin=trash')) return 'trash'
  if (verb === 'create' || verb === 'createWithId') return 'new'
  return steps.some((other) => other.startsWith(`revisions.restore:${collection}`)) ? 'revision' : undefined
}

/**
 * `pipelines` with `content.complete` directly before every content write, in the group of the write, so that no
 * pipeline can put a document live with an empty required field.
 */
export function withLiveWritesJudged(
  pipelines: Record<string, PresetEntry[]>,
  model: ContentModel,
): Record<string, PresetEntry[]> {
  return Object.fromEntries(
    Object.entries(pipelines).map(([name, entries]) => {
      const steps = entries.flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]))
      const judged = (step: string): string[] => {
        const collection = liveWriteTarget(step)
        if (collection === undefined || steps.some((other) => isCompleteStep(other, collection))) return [step]
        return [completeStep(collection, originOf(step, steps), model), step]
      }
      return [
        name,
        entries.flatMap((entry): PresetEntry[] =>
          isAtomicGroup(entry) ? [{ atomic: entry.atomic.flatMap(judged) }] : judged(entry),
        ),
      ]
    }),
  )
}

/** The content writes of `entries` that no `content.complete` stands before, each with the step that would judge it. */
export function unjudgedWrites(
  entries: readonly PresetEntry[],
  model: ContentModel,
): { collection: string; expected: string }[] {
  const steps = entries.flatMap((entry) => (isAtomicGroup(entry) ? [...entry.atomic] : [entry]))
  return steps.flatMap((step, index) => {
    const collection = liveWriteTarget(step)
    if (collection === undefined || steps.slice(0, index).some((other) => isCompleteStep(other, collection))) return []
    return [{ collection, expected: completeStep(collection, originOf(step, steps), model) }]
  })
}

/**
 * One warning per content write of `pipelines` that no `content.complete` stands before: a pipeline the project wrote
 * itself, which `definePreset()` does not compose. Writes of a collection the model does not have are not judged.
 */
export function unjudgedPipelineWarnings(
  pipelines: readonly { name: string; steps: readonly PresetEntry[] }[],
  model: ContentModel,
): { code: 'preset/live-write-not-judged'; pipeline: string; message: string; hint: string }[] {
  return pipelines.flatMap(({ name, steps }) =>
    unjudgedWrites(steps, model)
      .filter(({ collection }) => Object.hasOwn(model.collections, collection))
      .map(({ collection, expected }) => ({
        code: 'preset/live-write-not-judged' as const,
        pipeline: name,
        message: `preset: pipeline "${name}" writes "${collection}" without "content.complete:${collection}" before the write, so an empty required field goes live unnoticed`,
        hint: `run "${expected}" directly before the write, in its atomic group`,
      })),
  )
}
