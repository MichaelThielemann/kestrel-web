import { parseStepArgument } from '@michaelthielemann/kestrel-contracts/helpers/step-argument'
import { pipelineSteps, type PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import type { PresetProblem, PresetSink } from './checkPreset'
import type { CollectionModel } from './collections'
import { parsedConfigOf, valueOf } from './module-config'
import { routedCollections } from './paths'

const CODE = 'preset/page-fallback'
const DELIVERY_MODULE = '@michaelthielemann/kestrel-delivery-static'
const SIGNED_IN = 'authn.requireUser'
const READS: ReadonlySet<string> = new Set([
  'site.resolve',
  'site.resolveLinks',
  'site.route',
  'content.get',
  'content.list',
])

/** A pipeline problem of the pages' languages, whose message names the pipeline and the step. */
export type PageFallbackProblem = PresetProblem & { pipeline: string; hint: string }

interface PipelineShape {
  name: string
  steps: readonly PipelineEntry<string>[]
}

function asksForDefaultLanguage(step: string, routed: ReadonlySet<string>): boolean {
  const separator = step.indexOf(':')
  if (separator === -1 || !READS.has(step.slice(0, separator))) return false
  const { target, raw } = parseStepArgument(step.slice(separator + 1))
  return routed.has(target) && raw.fallback === 'true'
}

/**
 * Each step that reads one of the routed `collections` with `fallback=true` for a caller who need not be signed in: every
 * one before `authn.requireUser`, or in a pipeline without it.
 */
export function pageFallbackProblems(
  pipelines: readonly PipelineShape[],
  collections: Record<string, CollectionModel>,
): PageFallbackProblem[] {
  const routed = new Set(routedCollections(collections))
  return pipelines.flatMap(({ name, steps: entries }) => {
    const steps = pipelineSteps(entries)
    const signedIn = steps.indexOf(SIGNED_IN)
    return (signedIn === -1 ? steps : steps.slice(0, signedIn))
      .filter((step) => asksForDefaultLanguage(step, routed))
      .map((step) => ({
        code: CODE,
        pipeline: name,
        message: `"${name}" runs "${step}", which asks for the values of the default language where a translation has none, while a page holds only the values of its own language`,
        hint: 'remove fallback=true from the step',
      }))
  })
}

/** The {@link pageFallbackProblems} of the booted `pipelines` that an HTTP trigger reaches, `httpPipelines` by name. */
export function bootedPageFallbackProblems(
  pipelines: readonly PipelineShape[],
  httpPipelines: readonly string[],
  collections: Record<string, CollectionModel>,
): PageFallbackProblem[] {
  const reached = new Set(httpPipelines)
  return pageFallbackProblems(
    pipelines.filter(({ name }) => reached.has(name)),
    collections,
  )
}

/** Reports the {@link pageFallbackProblems} of the composed `pipelines`, and `fallback: true` of delivery-static. */
export function checkPageFallback(
  pipelines: readonly PipelineShape[],
  collections: Record<string, CollectionModel>,
  modules: readonly { use: string; config?: unknown }[],
  sink: PresetSink,
): void {
  for (const problem of pageFallbackProblems(pipelines, collections))
    sink.report({ ...problem, message: `preset: ${problem.message}` })
  const delivery = parsedConfigOf(modules, DELIVERY_MODULE)
  if (delivery === undefined || valueOf(delivery, 'fallback') !== true) return
  sink.report({
    code: CODE,
    message: `preset: module "${DELIVERY_MODULE}" has fallback: true, which fills the empty fields of an exported translation from the default language, its noindex included, while a page holds only the values of its own language`,
    hint: 'remove fallback from the config of delivery-static; fallback of a data file stays',
  })
}
