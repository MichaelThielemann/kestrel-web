import type { InsightsManifest, InsightsModule, InsightsPipelineStep } from '#kestrel-admin/types/api'
import { configCategory } from '#kestrel-admin/utils/insights-config'

export type StepSegment =
  { kind: 'step'; step: InsightsPipelineStep } | { kind: 'group'; steps: InsightsPipelineStep[] }

/** Groups consecutive steps that share the same `atomic` ordinal into one segment, for rendering a pipeline's atomic group as a bracket around its steps. */
export function stepSegments(steps: InsightsPipelineStep[]): StepSegment[] {
  const segments: StepSegment[] = []
  for (const step of steps) {
    const last = segments[segments.length - 1]
    if (step.atomic !== undefined && last?.kind === 'group' && last.steps[0]?.atomic === step.atomic) {
      last.steps.push(step)
    } else if (step.atomic !== undefined) {
      segments.push({ kind: 'group', steps: [step] })
    } else {
      segments.push({ kind: 'step', step })
    }
  }
  return segments
}

export interface GraphNode {
  id: string
  kind: 'module' | 'trigger'
  label: string
  module?: InsightsModule
  trigger?: { kind: 'http' | 'event' | 'cron'; count: number }
  /** The dependency level of a module, 1 for a module that requires nothing another module provides; 0 for a trigger. */
  level: number
  counts: {
    config: number
    errors: number
    /** Required config values that are missing. */
    notOk: number
  }
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  kind: 'contract' | 'contract-optional' | 'pipeline' | 'trigger' | 'event'
  label: string
  pipelines?: string[]
  sourceHandle: string
  targetHandle: string
}

export interface BuildGraphOptions {
  contracts?: boolean
  pipelines?: boolean
  triggers?: boolean
  events?: boolean
}

const TRIGGER_KINDS = ['http', 'event', 'cron'] as const
type TriggerKind = (typeof TRIGGER_KINDS)[number]

function errorCountOf(module: InsightsModule, manifest: InsightsManifest): number {
  const codes = new Set<string>()
  for (const step of manifest.steps) {
    if (step.module !== module.name || !step.description?.errors) continue
    for (const code of Object.keys(step.description.errors)) codes.add(code)
  }
  return codes.size
}

function providerOf(manifest: InsightsManifest, contract: string): InsightsModule | undefined {
  return manifest.modules.find((m) => m.provides.includes(contract))
}

const EMIT_SPEC = 'events.emit:'

function emittedBy(pipeline: InsightsManifest['pipelines'][number]): string[] {
  return pipeline.steps
    .filter((step) => step.spec.startsWith(EMIT_SPEC))
    .map((step) => step.spec.slice(EMIT_SPEC.length))
}

interface EventProducer {
  module: string
  pipeline?: string
}

function eventProducers(manifest: InsightsManifest): Map<string, EventProducer[]> {
  const producers = new Map<string, EventProducer[]>()
  const add = (event: string, producer: EventProducer | undefined) => {
    if (producer === undefined) return
    const known = producers.get(event) ?? []
    if (!known.some((p) => p.module === producer.module && p.pipeline === producer.pipeline))
      producers.set(event, [...known, producer])
  }
  for (const pipeline of manifest.pipelines) {
    const module = firstStepModule(pipeline)
    for (const event of emittedBy(pipeline))
      add(event, module === undefined ? undefined : { module, pipeline: pipeline.name })
  }
  for (const module of manifest.modules) for (const event of module.emits) add(event, { module: module.name })
  return producers
}

function firstStepModule(pipeline: InsightsManifest['pipelines'][number]): string | undefined {
  return pipeline.steps[0]?.module
}

/**
 * The dependency level of every module: 1 when it requires no contract another module provides, otherwise one more than
 * the deepest provider it requires. Optional contracts do not count; a cycle is cut where it closes.
 */
export function moduleLevels(manifest: InsightsManifest): Map<string, number> {
  const levels = new Map<string, number>()
  const walking = new Set<string>()

  function levelOf(module: InsightsModule): number {
    const known = levels.get(module.name)
    if (known !== undefined) return known
    walking.add(module.name)
    let deepest = 0
    for (const contract of module.requires) {
      const provider = providerOf(manifest, contract)
      if (provider === undefined || provider.name === module.name || walking.has(provider.name)) continue
      deepest = Math.max(deepest, levelOf(provider))
    }
    walking.delete(module.name)
    levels.set(module.name, deepest + 1)
    return deepest + 1
  }

  for (const module of manifest.modules) levelOf(module)
  return levels
}

export interface ModuleRelations {
  /** The modules whose contracts this module requires. */
  uses: string[]
  /** The modules that require a contract this module provides. */
  usedBy: string[]
  /** The events this module sends: through the pipeline it starts, or listed in its own `emits`. */
  sends: { event: string; pipeline?: string }[]
  /** The events that start a pipeline whose first step belongs to this module, with that pipeline. */
  receives: { event: string; pipeline: string }[]
}

export function moduleRelations(manifest: InsightsManifest, name: string): ModuleRelations {
  const module = manifest.modules.find((m) => m.name === name)
  if (module === undefined) return { uses: [], usedBy: [], sends: [], receives: [] }
  const uses = new Set<string>()
  for (const contract of module.requires) {
    const provider = providerOf(manifest, contract)
    if (provider !== undefined && provider.name !== name) uses.add(provider.name)
  }
  const usedBy = manifest.modules
    .filter((m) => m.name !== name && m.requires.some((contract) => module.provides.includes(contract)))
    .map((m) => m.name)
  const receives = manifest.triggers.events
    .filter((trigger) => {
      const pipeline = manifest.pipelines.find((p) => p.name === trigger.pipeline)
      return pipeline !== undefined && firstStepModule(pipeline) === name
    })
    .map((trigger) => ({ event: trigger.event, pipeline: trigger.pipeline }))
  const sends = [...eventProducers(manifest)].flatMap(([event, producers]) =>
    producers.filter((p) => p.module === name).map((p) => ({ event, pipeline: p.pipeline })),
  )
  return { uses: [...uses], usedBy, sends, receives }
}

export function buildGraph(
  manifest: InsightsManifest,
  options?: BuildGraphOptions,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const contracts = options?.contracts ?? true
  const pipelines = options?.pipelines ?? true
  const triggers = options?.triggers ?? true
  const events = options?.events ?? true
  const levels = moduleLevels(manifest)

  const nodes: GraphNode[] = manifest.modules.map((module) => ({
    id: module.name,
    kind: 'module',
    label: module.name,
    module,
    level: levels.get(module.name) ?? 1,
    counts: {
      config: module.config.variables.length,
      errors: errorCountOf(module, manifest),
      notOk: module.config.variables.filter((v) => configCategory(v) === 'notOk').length,
    },
  }))

  const edges: GraphEdge[] = []

  if (contracts) {
    for (const module of manifest.modules) {
      for (const contract of module.requires) {
        const provider = providerOf(manifest, contract)
        if (!provider || provider.name === module.name) continue
        edges.push({
          id: `contract:${provider.name}:${module.name}:${contract}`,
          source: provider.name,
          target: module.name,
          kind: 'contract',
          label: contract,
          sourceHandle: 'contracts-out',
          targetHandle: 'contracts-in',
        })
      }
      for (const contract of module.optional) {
        const provider = providerOf(manifest, contract)
        if (!provider || provider.name === module.name) continue
        edges.push({
          id: `contract-optional:${provider.name}:${module.name}:${contract}`,
          source: provider.name,
          target: module.name,
          kind: 'contract-optional',
          label: contract,
          sourceHandle: 'contracts-out',
          targetHandle: 'contracts-in',
        })
      }
    }
  }

  if (pipelines) {
    const pipelineEdges = new Map<string, { source: string; target: string; pipelines: string[] }>()
    for (const pipeline of manifest.pipelines) {
      for (let i = 0; i < pipeline.steps.length - 1; i++) {
        const source = pipeline.steps[i]?.module
        const target = pipeline.steps[i + 1]?.module
        if (!source || !target || source === target) continue
        const key = `${source}->${target}`
        const existing = pipelineEdges.get(key)
        if (existing) {
          if (!existing.pipelines.includes(pipeline.name)) existing.pipelines.push(pipeline.name)
        } else {
          pipelineEdges.set(key, { source, target, pipelines: [pipeline.name] })
        }
      }
    }
    for (const [key, value] of pipelineEdges) {
      const label =
        value.pipelines.length > 1 ? `${value.pipelines[0]} +${value.pipelines.length - 1}` : (value.pipelines[0] ?? '')
      edges.push({
        id: `pipeline:${key}`,
        source: value.source,
        target: value.target,
        kind: 'pipeline',
        label,
        pipelines: value.pipelines,
        sourceHandle: 'steps-out',
        targetHandle: 'steps-in',
      })
    }
  }

  if (triggers) {
    const countsByKind: Record<TriggerKind, number> = {
      http: manifest.triggers.http.length,
      event: manifest.triggers.events.length,
      cron: manifest.triggers.crons.length,
    }
    const pipelinesByKind: Record<TriggerKind, string[]> = {
      http: manifest.triggers.http.map((t) => t.pipeline),
      event: manifest.triggers.events.map((t) => t.pipeline),
      cron: manifest.triggers.crons.map((t) => t.pipeline),
    }

    for (const kind of TRIGGER_KINDS) {
      if (countsByKind[kind] === 0) continue
      const nodeId = `trigger:${kind}`
      nodes.push({
        id: nodeId,
        kind: 'trigger',
        label: kind,
        trigger: { kind, count: countsByKind[kind] },
        level: 0,
        counts: { config: 0, errors: 0, notOk: 0 },
      })

      const targetPipelines = new Map<string, string[]>()
      for (const pipelineName of pipelinesByKind[kind]) {
        const pipeline = manifest.pipelines.find((p) => p.name === pipelineName)
        const targetModule = pipeline ? firstStepModule(pipeline) : undefined
        if (!targetModule) continue
        const existing = targetPipelines.get(targetModule)
        if (existing) {
          if (!existing.includes(pipelineName)) existing.push(pipelineName)
        } else {
          targetPipelines.set(targetModule, [pipelineName])
        }
      }
      for (const [targetModule, pipelineNames] of targetPipelines) {
        edges.push({
          id: `trigger:${kind}:${targetModule}`,
          source: nodeId,
          target: targetModule,
          kind: 'trigger',
          label: String(pipelineNames.length),
          pipelines: pipelineNames,
          sourceHandle: 'trigger-out',
          targetHandle: 'trigger-in',
        })
      }
    }
  }

  if (events) {
    const receivers = new Map<string, string[]>()
    for (const trigger of manifest.triggers.events) {
      const pipeline = manifest.pipelines.find((p) => p.name === trigger.pipeline)
      const receiver = pipeline ? firstStepModule(pipeline) : undefined
      if (receiver === undefined) continue
      receivers.set(trigger.event, [...(receivers.get(trigger.event) ?? []), receiver])
    }
    const byPair = new Map<string, { source: string; target: string; events: string[] }>()
    for (const [event, producers] of eventProducers(manifest)) {
      for (const { module: producer } of producers) {
        for (const receiver of receivers.get(event) ?? []) {
          if (receiver === producer) continue
          const key = `${producer}->${receiver}`
          const pair = byPair.get(key) ?? { source: producer, target: receiver, events: [] }
          if (!pair.events.includes(event)) pair.events.push(event)
          byPair.set(key, pair)
        }
      }
    }
    for (const [key, pair] of byPair) {
      edges.push({
        id: `event:${key}`,
        source: pair.source,
        target: pair.target,
        kind: 'event',
        label: pair.events.length > 1 ? `${pair.events[0]} +${pair.events.length - 1}` : (pair.events[0] ?? ''),
        sourceHandle: 'events-out',
        targetHandle: 'events-in',
      })
    }
  }

  return { nodes, edges }
}
