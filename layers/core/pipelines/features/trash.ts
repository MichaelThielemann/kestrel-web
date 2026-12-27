import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import { isAtomicGroup, pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import type { PresetStep } from '../../module-registry'
import { resolveWorkflow } from '../../collections-ui/workflow'
import type { PresetContext } from '../base'
import { entriesWithout, lastStepOf } from '../compose'
import type { PresetEntry } from '../compose'
import { collectionNames, hasLocalizedField, isGenericCollection, DEFAULT_COLLECTIONS } from '../collections'
import type { CollectionModel } from '../collections'
import { isRoutedCollection } from '../capabilities'
import { RESTORED_FROM_TRASH_CHANGE } from '../delivery-names'
import type { FeatureModule } from '../index'
import { addressArguments } from '../paths'

const CONTENT_DEFAULT_MODULE = '@michaelthielemann/kestrel-content-default'

/** The content-default config key that gives the module a trash; `presetModuleConfig()` writes it with the `trash` feature. */
export const TRASH_RETENTION_KEY = 'trashRetentionDays'

/** Whether `modules` configure content-default with `trashRetentionDays`, which is what gives it a trash. */
export function contentTrashConfigured(modules: readonly { use: string; config?: unknown }[] | undefined): boolean {
  const entry = modules?.find((candidate) => candidate.use === CONTENT_DEFAULT_MODULE)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null && typeof Reflect.get(config, TRASH_RETENTION_KEY) === 'number'
}

/** The pipeline that deletes what has stayed in the trash of any collection past its retention. */
export const TRASH_PURGE_EXPIRED_PIPELINE = 'purgeExpiredTrash'

/** The pipeline that clears the deleter recorded in trash entries when that user is deleted. */
export const TRASH_ANONYMIZE_PIPELINE = 'anonymizeTrashActor'

/** The pipelines of one collection's trash, by role. */
export interface TrashPipelineNames {
  list: string
  restore: string
  restoreTranslation: string
  purge: string
  empty: string
}

export function trashPipelineNames(name: string): TrashPipelineNames {
  const { plural, singular } = collectionNames(name)
  return {
    list: `list${plural}Trash`,
    restore: `restore${singular}FromTrash`,
    restoreTranslation: `restore${singular}TranslationFromTrash`,
    purge: `purge${plural}Trash`,
    empty: `empty${plural}Trash`,
  }
}

/** The collections whose deleted documents the trash keeps: every generic multi collection. */
export function trashedCollections(collections: Record<string, CollectionModel>): [string, CollectionModel][] {
  return Object.entries(collections).filter(([name, model]) => isGenericCollection(name) && model.kind === 'multi')
}

function trashTriggers(name: string, model: CollectionModel): TriggerConfig[] {
  const names = trashPipelineNames(name)
  return [
    { http: `GET /admin/${name}/trash`, pipeline: names.list },
    { http: `POST /admin/${name}/trash/purge`, pipeline: names.purge },
    { http: `POST /admin/${name}/trash/empty`, pipeline: names.empty },
    { http: `POST /admin/${name}/trash/:entry/restore`, pipeline: names.restore },
    ...(hasLocalizedField(model)
      ? [{ http: `POST /admin/${name}/trash/:entry/restore-translation`, pipeline: names.restoreTranslation }]
      : []),
  ]
}

function purgeGroup(name: string, revisions: boolean): PresetEntry<PresetStep> {
  return { atomic: [...(revisions ? [`revisions.removeTrashed:${name}` as const] : []), `content.purgeTrash:${name}`] }
}

function withInGroup(entries: readonly PresetEntry[], replace: string, steps: readonly string[]): PresetEntry[] {
  return entries.map((entry): PresetEntry => {
    if (isAtomicGroup(entry))
      return { atomic: entry.atomic.flatMap((step) => (step === replace ? [...steps] : [step])) }
    return entry
  })
}

const SANITIZE_HTML = 'validate.sanitizeHtml:'

function judgedAsStored(entries: readonly PresetEntry[], name: string): PresetEntry[] {
  const judged = [`workflow.guard:${name}`, `references.check:${name}`]
  const asStored = [`validate.check:${name}.`, `validate.sanitize:${name}.`, SANITIZE_HTML]
  const swap = (step: string): string =>
    judged.includes(step) || asStored.some((prefix) => step.startsWith(prefix)) ? `${step}?origin=trash` : step
  return entries.map((entry): PresetEntry =>
    isAtomicGroup(entry) ? { atomic: entry.atomic.map(swap) } : typeof entry === 'string' ? swap(entry) : entry,
  )
}

function missingNamed(name: string, body: readonly PresetEntry[]): PresetEntry[] {
  return pipelineSteps(body).includes(`references.check:${name}?origin=trash`) ? [`references.nameMissing:${name}`] : []
}

type LiveRule = { field: string; value: string; initial: string; address: readonly string[] } | 'always' | undefined

function requireRestorable(name: string, live: LiveRule): string {
  if (live === undefined) return `content.requireRestorable:${name}`
  if (live === 'always') return `content.requireRestorable:${name}?always=true`
  return `content.requireRestorable:${name}?liveField=${encodeURIComponent(live.field)}&live=${encodeURIComponent(live.value)}&${[`initial=${encodeURIComponent(live.initial)}`, ...live.address].join('&')}`
}

function findUnrestorable(name: string, saving: readonly PresetEntry[]): PresetEntry[] {
  const steps = pipelineSteps(saving)
  const html = steps.flatMap((step) => (step.startsWith(SANITIZE_HTML) ? [step.slice(SANITIZE_HTML.length)] : []))
  if (html.length === 0 && !steps.some((step) => step.startsWith(`validate.check:${name}.`))) return []
  return [`validate.findUnrestorable:${name}${html.length === 0 ? '' : `?html=${html.join(',')}`}`]
}

function restoreDocument(name: string, create: readonly PresetEntry[], routed: boolean, live: LiveRule): PresetEntry[] {
  const { singular, event } = collectionNames(name)
  const created = `events.emit:${event}.created`
  if (lastStepOf(create) !== created)
    throw new Error(`preset: feature "trash" expects pipeline "create${singular}" to end with "${created}"`)
  const head: PresetEntry[] = [
    'authn.requireUser',
    `authz.require:${name}.write`,
    `content.loadTrash:${name}?kind=document`,
    `content.planImport:${name}`,
    ...(routed ? [`site.planImport:${name}`] : []),
    ...findUnrestorable(name, create),
    requireRestorable(name, live),
  ]
  const written = entriesWithout(`create${singular}`, create, [
    'authn.requireUser',
    `authz.require:${name}.write`,
    created,
  ])
  const body = judgedAsStored(
    withInGroup(written, `content.create:${name}`, [
      `content.createWithId:${name}?origin=trash`,
      `content.dropTrash:${name}`,
    ]),
    name,
  )
  return [...head, ...body, ...missingNamed(name, body), `events.emit:${event}.${RESTORED_FROM_TRASH_CHANGE}`]
}

function restoreTranslation(name: string, update: readonly PresetEntry[], live: LiveRule): PresetEntry[] {
  const { singular } = collectionNames(name)
  const updated = lastStepOf(update)
  if (updated !== `events.emit:${collectionNames(name).event}.updated`) {
    throw new Error(
      `preset: feature "trash" expects pipeline "update${singular}" to end with "events.emit:${collectionNames(name).event}.updated"`,
    )
  }
  const head: PresetEntry[] = [
    'authn.requireUser',
    `authz.require:${name}.write`,
    `content.loadTrash:${name}?kind=translation`,
    ...findUnrestorable(name, update),
    requireRestorable(name, live),
  ]
  const written = entriesWithout(`update${singular}`, update, [
    'authn.requireUser',
    `authz.require:${name}.write`,
    updated,
  ])
  const target = pipelineSteps(written).find((step) => step.startsWith(`content.update:${name}`))
  if (target === undefined)
    throw new Error(`preset: feature "trash" expects pipeline "update${singular}" to run "content.update:${name}"`)
  const body = judgedAsStored(
    withInGroup(written, target, [
      `${target}${target.includes('?') ? '&' : '?'}origin=trash`,
      `content.dropTrash:${name}`,
    ]),
    name,
  )
  return [...head, ...body, ...missingNamed(name, body), updated]
}

export default function trash(context: PresetContext): FeatureModule {
  const collections = context.collections ?? DEFAULT_COLLECTIONS
  const entries = trashedCollections(collections)
  const revisions = context.revisionsRecorded === true

  const pipelines: Record<string, PresetEntry<PresetStep>[]> = {}
  const patches: FeatureModule['patches'][number][] = []
  const triggers: TriggerConfig[] = []
  const purgeExpired: PresetEntry<PresetStep>[] = []

  for (const [name, model] of entries) {
    const { singular } = collectionNames(name)
    const names = trashPipelineNames(name)
    pipelines[names.list] = ['authn.requireUser', `authz.require:${name}.write`, `content.listTrash:${name}`]
    pipelines[names.purge] = [
      'authn.requireUser',
      `authz.require:${name}.delete`,
      `content.selectTrash:${name}`,
      purgeGroup(name, revisions),
    ]
    pipelines[names.empty] = [
      'authn.requireUser',
      `authz.require:${name}.delete`,
      `content.selectAllTrash:${name}`,
      purgeGroup(name, revisions),
    ]
    purgeExpired.push(`content.selectExpiredTrash:${name}`, purgeGroup(name, revisions))
    patches.push(
      {
        pipeline: names.purge,
        steps: [`references.dropReferenced:${name}`],
        when: 'references',
        at: 'after',
        anchor: `content.selectTrash:${name}`,
      },
      {
        pipeline: names.empty,
        steps: [`references.dropReferenced:${name}`],
        when: 'references',
        at: 'after',
        anchor: `content.selectAllTrash:${name}`,
      },
    )
    patches.push({
      pipeline: `delete${singular}`,
      steps: [`content.trash:${name}`],
      at: 'before',
      anchor: `content.remove:${name}`,
    })
    if (hasLocalizedField(model)) {
      patches.push({
        pipeline: `delete${singular}Translation`,
        steps: [`content.trashTranslation:${name}`],
        at: 'before',
        anchor: `content.removeTranslation:${name}`,
      })
    }
    triggers.push(...trashTriggers(name, model))
  }
  if (purgeExpired.length > 0) pipelines[TRASH_PURGE_EXPIRED_PIPELINE] = purgeExpired
  if (entries.length > 0) {
    pipelines[TRASH_ANONYMIZE_PIPELINE] = ['content.anonymizeTrashActor']
    triggers.push({ event: 'user.deleted', pipeline: TRASH_ANONYMIZE_PIPELINE })
  }

  return {
    modules: [],
    pipelines,
    patches,
    triggers,
    derive: (composed) => {
      const derived: Record<string, PresetEntry[]> = {}
      for (const [name, model] of entries) {
        const { singular } = collectionNames(name)
        const names = trashPipelineNames(name)
        const create = composed[`create${singular}`]
        const update = composed[`update${singular}`]
        const workflow = resolveWorkflow(name, model, context.collectionsUi?.[name])
        const routed = isRoutedCollection(name, model)
        const live: LiveRule =
          workflow === undefined
            ? routed
              ? 'always'
              : undefined
            : {
                field: workflow.field,
                value: workflow.live,
                initial: workflow.draft,
                address: addressArguments(name, model, context.modules ?? []),
              }
        if (create !== undefined) derived[names.restore] = restoreDocument(name, create, routed, live)
        if (update !== undefined && hasLocalizedField(model))
          derived[names.restoreTranslation] = restoreTranslation(name, update, live)
      }
      return derived
    },
  }
}
