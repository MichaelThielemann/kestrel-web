import { REDIRECTS_REQUEUE_PIPELINE } from '../pipelines/features/redirects'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  findCalls,
  firstArgument,
  objectProperty,
  parseTs,
  replaceModuleListEntry,
  span,
  stringValue,
  walk,
} from '@michaelthielemann/kestrel-upgrade/codemods'
import type { Edit, LoadedProject, RuleContext, SwitchEditsResult } from '@michaelthielemann/kestrel-upgrade/plugin'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { delaysFor, lanesFor } from '../pipelines/checkPreset'
import type { Feature, PresetOptions } from '../pipelines/checkPreset'
import {
  PAGE_DELIVERY_PIPELINES,
  REFRESH_INDEXES_PIPELINE,
  REFRESH_LLMS_PIPELINE,
  REPUBLISH_OUTPUT_PIPELINE,
  dependentsPipelineNames,
} from '../pipelines/features/delivery'
import { AUDIT_CHANGE_PIPELINES } from '../pipelines/features/audit'
import { REBUILD_INDEXES_AFTER_MIGRATIONS } from '../pipelines/features/migrations'
import { PATH_PIPELINES } from '../pipelines/paths'
import { addStringToNamedExportArray, dependenciesRender, hasModuleEntry, setDependenciesRender } from './edits'
import { renderDependenciesText } from './deliveryDependenciesRule'
import { layerProjectData } from './load'
import { queueEmitPlacementEdits } from './overrideEmit'
import { findFeaturesArrayFile, packageJsonPath, presetOptionsCast } from './ruleHelpers'

const SERVERLESS_MARKER_FILES = ['vercel.json', 'netlify.toml', 'wrangler.toml', 'serverless.yml', 'template.yaml']
const EVENTS_DIRECT_PACKAGE = '@michaelthielemann/kestrel-events-direct'
const EVENTS_QUEUE_PACKAGE = '@michaelthielemann/kestrel-events-queue'
const DELIVERY_STATIC_PACKAGE = '@michaelthielemann/kestrel-delivery-static'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const LONG_LIVED_PRESETS: readonly string[] = ['node-server', 'node', 'node-cluster', 'bun', 'deno-server']
const NITRO_PRESET_VARIABLE = /NITRO_PRESET/g
const VALUE_TOKEN = `(["']?)([^\\s"'&;|]*)`
const NITRO_PRESET_VALUE = new RegExp(`NITRO_PRESET(?:[ \\t]*=[ \\t]*|[ \\t]+)${VALUE_TOKEN}`, 'y')
const VARIABLE_REFERENCE = /^\$(?:\{(\w+)\}|(\w+))$/
const LITERAL = /^[\w-]+$/

function isLongLived(preset: string | undefined): boolean {
  return preset !== undefined && LONG_LIVED_PRESETS.includes(preset)
}

function referencedName(token: string): string | undefined {
  const match = VARIABLE_REFERENCE.exec(token)
  return match?.[1] ?? match?.[2]
}

function assignedTokens(text: string, name: string): string[] {
  const equals = new RegExp(`(?<![\\w$])${name}[ \\t]*=[ \\t]*${VALUE_TOKEN}`, 'g')
  const declared = new RegExp(`^[ \\t]*(?:ARG|ENV)[ \\t]+${name}[ \\t]+${VALUE_TOKEN}`, 'gm')
  return [...text.matchAll(equals), ...text.matchAll(declared)]
    .map((match) => match[2] ?? '')
    .filter((token) => referencedName(token) !== name)
}

function resolvesToLongLived(text: string, name: string, seen: readonly string[] = []): boolean {
  if (seen.includes(name)) return false
  const tokens = assignedTokens(text, name)
  const resolved = (token: string): boolean => {
    const reference = referencedName(token)
    return reference === undefined
      ? LITERAL.test(token) && isLongLived(token)
      : resolvesToLongLived(text, reference, [...seen, name])
  }
  return tokens.length > 0 && tokens.every(resolved)
}

function everyNitroPresetLongLived(text: string): boolean {
  for (const occurrence of text.matchAll(NITRO_PRESET_VARIABLE)) {
    const at = occurrence.index
    if (text[at - 1] === '$' || (text[at - 1] === '{' && text[at - 2] === '$')) {
      if (!resolvesToLongLived(text, 'NITRO_PRESET')) return false
      continue
    }
    NITRO_PRESET_VALUE.lastIndex = at
    const token = NITRO_PRESET_VALUE.exec(text)?.[2]
    if (token === undefined) return false
    const reference = referencedName(token)
    if (reference === undefined ? !isLongLived(token) : !resolvesToLongLived(text, reference)) return false
  }
  return true
}

function nitroPresetMarker(ctx: RuleContext): string | undefined {
  const source = ctx.readFile(join(ctx.root, 'nuxt.config.ts'))
  if (source === undefined) return undefined
  const root = parseTs(source)
  let blocking: string | undefined
  walk(root, (node) => {
    if (blocking !== undefined || node.type !== 'ObjectExpression') return
    const nitro = objectProperty(node, 'nitro')
    if (nitro === undefined || nitro.type !== 'ObjectExpression') return
    const presetNode = objectProperty(nitro, 'preset')
    if (presetNode === undefined) return
    const preset = stringValue(presetNode)
    if (!isLongLived(preset)) blocking = preset ?? '(computed)'
  })
  return blocking === undefined ? undefined : `nitro.preset ("${blocking}") in nuxt.config.ts`
}

function nitroPresetScriptMarker(ctx: RuleContext): string | undefined {
  const source = ctx.readFile(packageJsonPath(ctx))
  if (source === undefined) return undefined
  try {
    const manifest: unknown = JSON.parse(source)
    const scripts: unknown = isRecord(manifest) ? manifest.scripts : undefined
    if (isRecord(scripts) && Object.values(scripts).some((s) => typeof s === 'string' && !everyNitroPresetLongLived(s)))
      return "NITRO_PRESET in package.json's scripts"
  } catch {
    return undefined
  }
  return undefined
}

const CONTAINER_FILES = ['Dockerfile', 'Containerfile', 'docker/Dockerfile', 'docker/Containerfile']

function nitroPresetFileMarker(ctx: RuleContext): string | undefined {
  const blocking = CONTAINER_FILES.find((name) => {
    const source = ctx.readFile(join(ctx.root, name))
    return source !== undefined && !everyNitroPresetLongLived(source)
  })
  return blocking === undefined ? undefined : `NITRO_PRESET in "${blocking}"`
}

function deploymentBlockers(ctx: RuleContext): string[] {
  const blockers: string[] = []
  const file = SERVERLESS_MARKER_FILES.find((m) => existsSync(join(ctx.root, m)))
  if (file !== undefined) blockers.push(`"${file}" suggests the process does not stay alive between requests`)
  const nitro = nitroPresetMarker(ctx) ?? nitroPresetScriptMarker(ctx) ?? nitroPresetFileMarker(ctx)
  if (nitro !== undefined) blockers.push(`${nitro} suggests the process does not stay alive between requests`)
  return blockers
}

function importsEventsDirectLiteral(source: string): boolean {
  return source.includes(`"${EVENTS_DIRECT_PACKAGE}"`) || source.includes(`'${EVENTS_DIRECT_PACKAGE}'`)
}

function queuedFeatures(ctx: RuleContext): Feature[] {
  return [...(presetOptionsCast(ctx)?.features ?? []), 'eventsQueue']
}

function queuedLanes(ctx: RuleContext): string {
  const lanes = lanesFor(queuedFeatures(ctx))
  return Object.entries(lanes)
    .map(([lane, members]) => `${lane}: [${members.map((m) => `"${m}"`).join(', ')}]`)
    .join(', ')
}

function queuedDelays(ctx: RuleContext): string {
  const collections = presetOptionsCast(ctx)?.collections
  const delays = Object.entries(
    delaysFor(queuedFeatures(ctx), { pages: collections === undefined || 'pages' in collections }),
  )
  return delays.length === 0 ? '' : `, delayMs: { ${delays.map(([pipeline, ms]) => `${pipeline}: ${ms}`).join(', ')} }`
}

function presetModuleConfigReactsToFeatures(source: string): boolean {
  const call = findCalls(parseTs(source), 'presetModuleConfig')[0]
  const options = call === undefined ? undefined : firstArgument(call)
  const value = options === undefined ? undefined : objectProperty(options, 'features')
  return value !== undefined && value.type === 'Identifier' && value.name === 'features'
}

function removeModuleListEntry(file: string, source: string, use: string): Edit | undefined {
  let found: ReturnType<typeof parseTs> | undefined
  walk(parseTs(source), (node) => {
    if (found !== undefined || node.type !== 'ObjectExpression') return
    if (stringValue(objectProperty(node, 'use')) === use) found = node
  })
  if (found === undefined) return undefined
  const { start, end } = span(found)
  const after = /^\s*,\s*/.exec(source.slice(end))
  if (after !== null) return { file, start, end: end + after[0].length, text: '' }
  const before = /,\s*$/.exec(source.slice(0, start))
  if (before !== null) return { file, start: start - before[0].length, end, text: '' }
  return { file, start, end, text: '' }
}

function handWrittenModuleListEdit(ctx: RuleContext, relayPipelines: readonly string[]): Edit | undefined {
  const source = ctx.readFile(ctx.project.configFile)
  if (source === undefined || !importsEventsDirectLiteral(source)) return undefined
  if (presetModuleConfigReactsToFeatures(source))
    return removeModuleListEntry(ctx.project.configFile, source, EVENTS_DIRECT_PACKAGE)
  const config = `{ relayPipelines: [${relayPipelines.map((p) => `"${p}"`).join(', ')}], lanes: { ${queuedLanes(ctx)} }${queuedDelays(ctx)} }`
  return replaceModuleListEntry(ctx.project.configFile, source, {
    use: EVENTS_DIRECT_PACKAGE,
    newUse: EVENTS_QUEUE_PACKAGE,
    config,
  })
}

function hasAtMostOneDeliveryModule(ctx: RuleContext): boolean {
  const count = ctx.project.input.config.modules.filter(
    (m) => m.use === EVENTS_DIRECT_PACKAGE || m.use === EVENTS_QUEUE_PACKAGE,
  ).length
  return count <= 1
}

/**
 * Supplies `UpgradePlugin.switchEdits` for a layer project: `offer/event-queue` keeps every gate (an
 * open event-payload or emits finding, the boot preview, no default when unverified) and only asks this
 * hook for the edits and any extra deployment markers. `presetModuleConfig()` derives the module list
 * from `features` at runtime, so the only edit a `presetModuleConfig()` project needs is adding
 * `"eventsQueue"` to `shared/model.ts`'s `features` array. A hand-written module list that names
 * `@michaelthielemann/kestrel-events-direct` literally in `kestrel.config.ts` also gets that entry
 * edited: deleted outright when `presetModuleConfig()`'s own `features:` argument is the same `features`
 * export the switch is adding `"eventsQueue"` to (it then supplies its own `events-queue` entry once that
 * lands, and keeping the literal would list the module twice), otherwise replaced with `events-queue` and
 * `relayPipelines` set to the `relayPipelines` this hook receives — the
 * value `offer/event-queue` already asked the `relay-pipelines` question for and verified — never a value
 * this hook computes on its own, as a second, independent all-or-nothing part: either edit failing to
 * locate makes the whole switch manual and names which one. That second part is left out entirely (not
 * offered, not required) when the project already has more than one delivery module — the features edit
 * alone then yields exactly one `events-queue` entry, from `presetModuleConfig()`'s own reactive one.
 * The replacing entry also gets the `lanes` of `lanesFor(features)` and the `delayMs` of `delaysFor(features)`, and a `kestrel-delivery-static` entry
 * written literally in `kestrel.config.ts` gets `dependencies.render: "events"` as a part of its own, since
 * the preset refuses queue delivery with background renders. An override whose watched emit the queue's
 * default runs inside the write's group gets it placed there, as a part of its own
 * (`queueEmitPlacementEdits`); an override that part cannot place leaves the switch as it is.
 */
export function layerSwitchEdits(ctx: RuleContext, relayPipelines: readonly string[]): Promise<SwitchEditsResult> {
  return new Promise((resolve) => {
    resolve(switchEditsOf(ctx, relayPipelines))
  })
}

function switchEditsOf(ctx: RuleContext, relayPipelines: readonly string[]): SwitchEditsResult {
  const file = findFeaturesArrayFile(ctx)
  const source = file === undefined ? undefined : ctx.readFile(file)
  const featuresEdit =
    file !== undefined && source !== undefined
      ? addStringToNamedExportArray(file, source, 'features', 'eventsQueue')
      : undefined
  const parts: Record<string, Edit[] | undefined> = {
    "shared/model.ts's features array": featuresEdit === undefined ? undefined : [featuresEdit],
  }
  const configSource = ctx.readFile(ctx.project.configFile)
  if (configSource !== undefined && importsEventsDirectLiteral(configSource) && hasAtMostOneDeliveryModule(ctx)) {
    const moduleListEdit = handWrittenModuleListEdit(ctx, relayPipelines)
    parts["kestrel.config.ts's hand-written events-direct entry"] =
      moduleListEdit === undefined ? undefined : [moduleListEdit]
  }
  if (
    configSource !== undefined &&
    hasModuleEntry(configSource, DELIVERY_STATIC_PACKAGE) &&
    dependenciesRender(configSource, DELIVERY_STATIC_PACKAGE) !== 'events'
  ) {
    const renderEdit = setDependenciesRender(
      ctx.project.configFile,
      configSource,
      DELIVERY_STATIC_PACKAGE,
      'events',
      renderDependenciesText('events'),
    )
    parts["kestrel.config.ts's delivery-static render mode"] = renderEdit === undefined ? undefined : [renderEdit]
  }
  const placement = queueEmitPlacementEdits(ctx)
  if (placement.length > 0) parts["kestrel.config.ts's overrides, their emits inside the write's group"] = placement
  return { parts, blockers: deploymentBlockers(ctx) }
}

const ALWAYS_IDEMPOTENT_PIPELINES: readonly string[] = [
  REPUBLISH_OUTPUT_PIPELINE,
  REFRESH_INDEXES_PIPELINE,
  REFRESH_LLMS_PIPELINE,
  PAGE_DELIVERY_PIPELINES.publish,
  PAGE_DELIVERY_PIPELINES.unpublish,
  'generateImageVariants',
  'auditAuth',
  'anonymizeAuditUser',
  ...Object.values(AUDIT_CHANGE_PIPELINES),
  'anonymizeTrashActor',
  PATH_PIPELINES.movedRedirects,
  PATH_PIPELINES.refreshRedirects,
  PATH_PIPELINES.movedDelivery,
  REDIRECTS_REQUEUE_PIPELINE,
  PATH_PIPELINES.rebuildAfterMigrations,
  REBUILD_INDEXES_AFTER_MIGRATIONS,
]

function presetOptionsOf(project: LoadedProject): PresetOptions | undefined {
  const data = layerProjectData(project)
  if (data?.presetOptions === undefined) return undefined
  return boundaryCast<PresetOptions>(data.presetOptions, 'host')
}

/**
 * Every event-triggered pipeline of the preset's own that `offer/event-queue` can skip its
 * `idempotent:<pipeline>` question for, because the module that runs it already guarantees running it
 * twice for one event is safe: `republishOutput` checks the current row before writing, and it,
 * `refreshIndexes`, `refreshLlms` and `refreshRedirects` are pure recomputations; `publishPage`/`unpublishPage` and each generic collection's own
 * `<name>Dependents` (plus `settingsDependents`/`mediaDependents`) write through an optimistic version
 * check or a plain state overwrite, never an increment; `generateImageVariants` dedupes in-process by
 * media id and every write is itself state-checked; `auditAuth` and `anonymizeAuditUser` dedupe by the
 * event's own `eventId` (`audit.record`) or are themselves idempotent state changes
 * (`audit.anonymize`, documented to change nothing on a second call); `pathsMovedRedirects` applies a move
 * only when its sequence number is newer than the stored one, `pathsMovedDelivery` and
 * `requeueRedirectCoverage` only mark outputs, and
 * `rebuildPathsAfterMigrations` recomputes the path index from the stored documents, as `rebuildIndexesAfterMigrations` does the
 * reference and link indexes (`references.scan` only re-checks the entries). A project's own event pipelines are
 * never included here — only what this preset's own modules already guarantee.
 */
export function layerIdempotentPipelines(project: LoadedProject): readonly string[] {
  const collections = presetOptionsOf(project)?.collections ?? {}
  return [...ALWAYS_IDEMPOTENT_PIPELINES, ...dependentsPipelineNames(collections)]
}
