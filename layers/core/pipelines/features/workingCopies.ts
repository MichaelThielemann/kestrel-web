import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import type { PresetStep } from '../../module-registry'
import type { PresetContext } from '../base'
import { entriesWithout, lastStepOf } from '../compose'
import type { Patch, PresetEntry } from '../compose'
import { fieldOptions, resolveWorkflow } from '../../collections-ui/workflow'
import type { Workflow } from '../../app/types/kestrel'
import { collectionNames, isGenericCollection, uncapitalize, DEFAULT_COLLECTIONS, adminListStep } from '../collections'
import type { CollectionModel } from '../collections'
import type { Feature } from '../checkPreset'
import { isRecord } from '../module-config'
import { liveStateLocked, liveWriteRule } from '../workflow'

export const WORKING_COPY_REVISIONS_MODULE = '@michaelthielemann/kestrel-revisions-default'

function revisionsConfigOf(modules: readonly { use: string; config?: unknown }[]): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === WORKING_COPY_REVISIONS_MODULE)
  const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return isRecord(config) ? config : {}
}

function strings(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : undefined
}

/** The `workingCopies` the revisions module entry in `modules` is configured with; empty without an entry. */
export function workingCopiesOf(modules: readonly { use: string; config?: unknown }[]): string[] {
  return strings(revisionsConfigOf(modules).workingCopies) ?? []
}

export interface WorkingCopyPipelineNames {
  read: string
  save: string
  apply: string
  discard: string
  list: string
}

export function workingCopyPipelineNames(name: string): WorkingCopyPipelineNames {
  const { singular, plural } = collectionNames(name)
  return {
    read: `${uncapitalize(singular)}WorkingCopy`,
    save: `save${singular}WorkingCopy`,
    apply: `apply${singular}WorkingCopy`,
    discard: `discard${singular}WorkingCopy`,
    list: `list${plural}WorkingCopies`,
  }
}

/** The permission that applies a copy and whether a person who saved into it may not: what the transitions into the live state require, else plain write access. */
export function applyRule(context: PresetContext, name: string): { permission: string; distinctEditor: boolean } {
  const rule = liveWriteRule(context.modules ?? [], context.collections ?? DEFAULT_COLLECTIONS, name)
  return rule === undefined || 'problem' in rule ? { permission: `${name}.write`, distinctEditor: false } : rule
}

export function workingCopyTriggers(name: string): TriggerConfig[] {
  const names = workingCopyPipelineNames(name)
  return [
    { http: `GET /admin/${name}/working-copies`, pipeline: names.list },
    { http: `GET /admin/${name}/:id/working-copy`, pipeline: names.read },
    { http: `PUT /admin/${name}/:id/working-copy`, pipeline: names.save },
    { http: `POST /admin/${name}/:id/working-copy/apply`, pipeline: names.apply },
    { http: `DELETE /admin/${name}/:id/working-copy`, pipeline: names.discard },
  ]
}

export function workingCopyPatches(name: string): Patch<Feature, PresetStep>[] {
  const { singular, plural } = collectionNames(name)
  return [
    {
      pipeline: `update${singular}`,
      steps: [`revisions.keepLive:${name}`],
      at: 'before',
      anchor: `content.update:${name}`,
    },
    {
      pipeline: `update${singular}`,
      steps: [`revisions.dropCopy:${name}?absorb=true`],
      at: 'after',
      anchor: `content.update:${name}`,
    },
    { pipeline: `listAll${plural}`, steps: [`revisions.markCopies:${name}`], at: 'after', anchor: adminListStep(name) },
  ]
}

function validationHead(body: readonly PresetEntry[]): PresetEntry[] {
  const group = body.findIndex(isAtomicGroup)
  return body.slice(0, group === -1 ? undefined : group)
}

function withoutKeepLive(entry: PresetEntry, name: string): PresetEntry {
  if (!isAtomicGroup(entry)) return entry
  const absorb = `revisions.dropCopy:${name}?absorb=true`
  return {
    atomic: entry.atomic
      .filter((step) => step !== `revisions.keepLive:${name}`)
      .map((step) => (step === absorb ? `revisions.dropCopy:${name}` : step)),
  }
}

/** The five pipelines of one collection, built from its composed `update` and `listAll`. */
export function workingCopyPipelines(
  context: PresetContext,
  name: string,
  update: readonly PresetEntry[],
  listAll: readonly PresetEntry[] | undefined,
): Record<string, PresetEntry[]> {
  const { singular, event } = collectionNames(name)
  const names = workingCopyPipelineNames(name)
  const { permission, distinctEditor } = applyRule(context, name)
  const distinct = distinctEditor ? '?distinctEditor=true' : ''
  const write = ['authn.requireUser', `authz.require:${name}.write`]
  const updated = `events.emit:${event}.updated`
  if (lastStepOf(update) !== updated) {
    throw new Error(`preset: feature "revisions" expects pipeline "update${singular}" to end with "${updated}"`)
  }
  const written = entriesWithout(`update${singular}`, update, [...write, updated])
  const pipelines: Record<string, PresetEntry[]> = {
    [names.read]: [...write, `revisions.readCopy:${name}`],
    [names.save]: [...write, ...validationHead(written), `revisions.saveCopy:${name}${distinct}`],
    [names.apply]: [
      'authn.requireUser',
      `authz.require:${permission}`,
      `revisions.applyCopy:${name}${distinct}`,
      ...written.map((entry) => withoutKeepLive(entry, name)),
      'revisions.reportCopy',
      updated,
    ],
    [names.discard]: [...write, `revisions.dropCopy:${name}`],
  }
  if (listAll !== undefined) {
    pipelines[names.list] = listAll.map((entry) =>
      entry === adminListStep(name) ? `revisions.listCopies:${name}` : entry,
    )
  }
  return pipelines
}

function liveStateFindings(
  context: PresetContext,
  name: string,
  model: CollectionModel,
  workflow: Workflow,
): { code: string; message: string }[] {
  const config = revisionsConfigOf(context.modules ?? [])
  const statusField = typeof config.statusField === 'string' ? config.statusField : 'status'
  if (workflow.field !== statusField) {
    return [
      {
        code: 'preset/working-copy-status-field',
        message: `preset: the workflow of "${name}" keeps its state in field "${workflow.field}", but the revisions module reads "${statusField}" for every collection, so a save would write straight onto the live page – keep the state of every collection in "workingCopies" in one field and set it as "statusField" of the revisions module, or take "${name}" out of "workingCopies"`,
      },
    ]
  }
  const configured = strings(config.liveStatuses)
  const liveStatuses = configured ?? ['published']
  const findings: { code: string; message: string }[] = []
  if (!liveStatuses.includes(workflow.live)) {
    findings.push({
      code: 'preset/working-copy-live-status',
      message: `preset: "${name}" is live in "${workflow.live}", which "liveStatuses" of the revisions module does not list, so a save would write straight onto the live page – add it to "liveStatuses", or take "${name}" out of "workingCopies"`,
    })
  }
  const states = fieldOptions(model, workflow.field) ?? [
    workflow.draft,
    ...(workflow.done === undefined ? [] : [workflow.done]),
  ]
  for (const state of states.filter((value) => value !== workflow.live && liveStatuses.includes(value))) {
    const counted =
      configured === undefined
        ? `"${state}" is the module's default of "liveStatuses" and`
        : `"liveStatuses" of the revisions module lists "${state}", which`
    findings.push({
      code: 'preset/working-copy-live-status',
      message: `preset: ${counted} is not live in "${name}", so a save of an entry in that state would be refused as if it were live – the module has one list for all collections: remove it from "liveStatuses" if no other collection is live in it, give them the same live state, or take "${name}" out of "workingCopies"`,
    })
  }
  return findings
}

/** What is wrong with the collections the revisions module keeps working copies for; empty when each can be composed. */
export function workingCopyFindings(
  context: PresetContext,
  revisionsEnabled: boolean,
): { code: string; message: string }[] {
  const collections = context.collections ?? DEFAULT_COLLECTIONS
  const findings: { code: string; message: string }[] = []
  const listed = context.workingCopies ?? []
  if (listed.length > 0 && !revisionsEnabled) {
    findings.push({
      code: 'preset/working-copy-without-revisions',
      message:
        'preset: "workingCopies" of the revisions module needs the feature "revisions" – without it no pipeline saves or applies a copy',
    })
    return findings
  }
  for (const name of listed) {
    const model: CollectionModel | undefined = collections[name]
    if (model === undefined || model.kind !== 'multi' || !isGenericCollection(name)) {
      findings.push({
        code: 'preset/working-copy-unknown-collection',
        message: `preset: "workingCopies" names "${name}", which is not a multi collection of the model`,
      })
      continue
    }
    const workflow = resolveWorkflow(name, model, context.collectionsUi?.[name])
    if (workflow === undefined) {
      findings.push({
        code: 'preset/working-copy-without-status',
        message: `preset: "workingCopies" names "${name}", which has no status field with a live value – nothing there is ever live, so no copy would be kept`,
      })
      continue
    }
    findings.push(...liveStateFindings(context, name, model, workflow))
    if (liveStateLocked(context.modules ?? [], collections, name)) {
      findings.push({
        code: 'preset/working-copy-locked-live',
        message: `preset: the live state of "${name}" is locked, so applying a working copy would be refused like any write – take the lock off the live state; with a working copy the live content changes only by applying one`,
      })
    }
    const rule = liveWriteRule(context.modules ?? [], collections, name)
    if (rule !== undefined && 'problem' in rule) {
      findings.push({
        code: 'preset/working-copy-live-permission',
        message: `preset: a working copy of "${name}" is applied under the permission of the transitions into the live state, but ${rule.problem} – give them one permission, or take the collection out of "workingCopies"`,
      })
    }
  }
  return findings
}
