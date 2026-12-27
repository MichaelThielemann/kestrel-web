import { describe, expect, it } from 'vitest'
import {
  applyEdits,
  arrayElements,
  findCalls,
  firstArgument,
  isArrayExpression,
  objectProperty,
  parseTs,
  stringValue,
} from '@michaelthielemann/kestrel-upgrade/codemods'
import type { AstNode } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { Edit, LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { definePipeline } from '@michaelthielemann/kestrel/definePipeline'
import type { PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { checkPreset } from '../pipelines/checkPreset'
import type { PresetOptions } from '../pipelines/checkPreset'
import { layerSwitchEdits } from './switchEdits'

const FILE = '/fake/kestrel.config.ts'
const RENDERER = '@michaelthielemann/kestrel-renderer-nuxt'
const DELIVERY_STATIC = '@michaelthielemann/kestrel-delivery-static'
const BASE_MODULES = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: RENDERER },
]
const collections = {
  settings: { kind: 'single' as const, fields: {} },
  pages: { kind: 'multi' as const, fields: { slug: {}, title: {}, body: {}, status: {} } },
}

interface Mode {
  modules: { use: string; config?: unknown }[]
  features: string[]
}

const DIRECT: Mode = {
  modules: [...BASE_MODULES, { use: '@michaelthielemann/kestrel-events-direct' }, { use: DELIVERY_STATIC, config: {} }],
  features: ['delivery'],
}
const QUEUE: Mode = {
  modules: [
    ...BASE_MODULES,
    {
      use: '@michaelthielemann/kestrel-events-queue',
      config: { lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] } },
    },
    { use: DELIVERY_STATIC, config: { dependencies: { render: 'events' } } },
  ],
  features: ['delivery', 'eventsQueue'],
}

function entryOf(node: AstNode): PipelineEntry {
  const atomic = node.type === 'ObjectExpression' ? objectProperty(node, 'atomic') : undefined
  if (isArrayExpression(atomic)) return { atomic: arrayElements(atomic).map((el) => stringValue(el) ?? '?') }
  return stringValue(node) ?? '?'
}

function overrideIn(source: string, pipelineName: string, which?: number): PipelineEntry[] {
  const calls = findCalls(parseTs(source), 'definePreset')
  const call = calls[which ?? calls.length - 1]!
  const array = objectProperty(objectProperty(firstArgument(call)!, 'overrides')!, pipelineName)
  return isArrayExpression(array) ? arrayElements(array).map(entryOf) : []
}

function presetOptions(mode: Mode, overrides: Record<string, PipelineEntry[]>): PresetOptions {
  return boundaryCast<PresetOptions>({ modules: mode.modules, features: mode.features, collections, overrides }, 'ast')
}

function problemsOf(
  source: string,
  mode: Mode,
  pipelineName: string,
): { code: string; pipeline?: string; message: string }[] {
  return checkPreset(presetOptions(mode, { [pipelineName]: overrideIn(source, pipelineName) })).problems.filter(
    (p) => p.pipeline === pipelineName,
  )
}

function contextFor(source: string, mode: Mode, pipelineName: string): RuleContext {
  const loaded = overrideIn(source, pipelineName)
  const project: LoadedProject = {
    input: {
      config: { modules: [], triggers: [], http: null },
      modules: {},
      pipelines: [definePipeline({ name: pipelineName, steps: loaded })],
    },
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [{ file: FILE, pipelines: [pipelineName] }],
    data: {
      presetProblems: problemsOf(source, mode, pipelineName),
      presetOptions: {
        modules: mode.modules,
        features: mode.features,
        collections,
        overrides: { [pipelineName]: loaded },
      },
    },
  }
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: (file) => (file === FILE ? source : undefined),
    answers: new Map(),
  }
}

function presetWith(steps: string): string {
  return `export const preset = definePreset({\n  overrides: {\n    setSettings: ${steps},\n  },\n});\n`
}

const SWITCH_PART = "kestrel.config.ts's overrides, their emits inside the write's group"
const WRITE_THEN_EMIT = `["authn.requireUser", "authz.require:settings.write", "validate.check:settings.navigation", { atomic: ["content.complete:settings", "content.set:settings?expectedUpdatedAt=required"] }, "events.emit:settings.updated", "events.relay"]`
const EMIT_IN_GROUP = `["authn.requireUser", "authz.require:settings.write", "validate.check:settings.navigation", { atomic: ["content.complete:settings", "content.set:settings?expectedUpdatedAt=required", "events.emit:settings.updated"] }, "events.relay"]`

async function placement(source: string): Promise<Edit[]> {
  return (await layerSwitchEdits(contextFor(source, DIRECT, 'setSettings'), [])).parts[SWITCH_PART] ?? []
}

async function switched(source: string): Promise<string> {
  const edits = await placement(source)
  expect(edits).toHaveLength(1)
  return applyEdits(source, edits).text
}

describe('the emit of an override on the switch to the queue', () => {
  it("goes inside the write's group when the override drops it", async () => {
    const source = presetWith(
      `["authn.requireUser", "authz.require:settings.write", "validate.check:settings.navigation", "content.complete:settings", "content.set:settings?expectedUpdatedAt=required", "delivery.exportLlms"]`,
    )
    const text = await switched(source)
    expect(text).toBe(presetWith(EMIT_IN_GROUP))
    expect(problemsOf(text, QUEUE, 'setSettings')).toEqual([])
    expect(await placement(text)).toEqual([])
  })

  it("moves into the write's group when it sits right after the group, as written for the inline delivery", async () => {
    const text = await switched(presetWith(WRITE_THEN_EMIT))
    expect(text).toBe(presetWith(EMIT_IN_GROUP))
    expect(problemsOf(text, QUEUE, 'setSettings')).toEqual([])
  })

  it('keeps the comments of the override where they are', async () => {
    const source = presetWith(`[
      "authn.requireUser", // who may write
      "authz.require:settings.write",
      { atomic: ["content.set:settings?expectedUpdatedAt=required"] }, // the write
      "events.emit:settings.updated",
      "events.relay",
    ]`)
    expect(await switched(source)).toBe(
      presetWith(`[
      "authn.requireUser", // who may write
      "authz.require:settings.write",
      { atomic: ["content.set:settings?expectedUpdatedAt=required", "events.emit:settings.updated"] }, // the write
      "events.relay",
    ]`),
    )
  })

  it('stays where it is when a step of the consumer sits between the group and the emit', async () => {
    const source = presetWith(
      `["authn.requireUser", { atomic: ["content.set:settings?expectedUpdatedAt=required"] }, "authn.identifyUser", "events.emit:settings.updated", "events.relay"]`,
    )
    expect(await placement(source)).toEqual([])
  })

  it('changes nothing when the emit already sits in the group', async () => {
    expect(await placement(presetWith(EMIT_IN_GROUP))).toEqual([])
  })
})
