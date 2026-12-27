import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import { isAtomicGroup } from '@michaelthielemann/kestrel/definePipeline'
import type { PresetStep } from '../../module-registry'
import type { PresetContext } from '../base'
import { entriesWithout, lastStepOf } from '../compose'
import type { PresetEntry } from '../compose'
import {
  collectionNames,
  hasLocalizedField,
  isGenericCollection,
  uncapitalize,
  DEFAULT_COLLECTIONS,
} from '../collections'
import type { CollectionModel } from '../collections'
import type { FeatureModule } from '../index'
import { workingCopyPatches, workingCopyPipelines, workingCopyTriggers } from './workingCopies'

export const REVISIONS_MODULE = '@michaelthielemann/kestrel-revisions-default'
export const REVISIONS_REASSIGN_RETRIED_EVENT = 'user.revisionsReassignRetried'
const REVISIONS_PRUNE_PIPELINE = 'pruneRevisions'
export const REVISIONS_REASSIGN_PIPELINE = 'reassignRevisionAuthor'
export const REVISIONS_REASSIGN_RETRY_PIPELINE = 'retryReassignRevisionAuthor'

export interface RevisionPipelineNames {
  revisions: string
  revision: string
  labelRevision: string
  restoreRevision: string
}

export function revisionPipelineNames(name: string): RevisionPipelineNames {
  const { singular } = collectionNames(name)
  const lower = uncapitalize(singular)
  return {
    revisions: `${lower}Revisions`,
    revision: `${lower}Revision`,
    labelRevision: `label${singular}Revision`,
    restoreRevision: `restore${singular}Revision`,
  }
}

function revisionedCollections(collections: Record<string, CollectionModel>): [string, CollectionModel][] {
  return Object.entries(collections).filter(([name, model]) => isGenericCollection(name) && model.kind === 'multi')
}

function revisionTriggers(name: string): TriggerConfig[] {
  const names = revisionPipelineNames(name)
  return [
    { http: `GET /admin/${name}/:id/revisions`, pipeline: names.revisions },
    { http: `GET /admin/${name}/:id/revisions/:revisionId`, pipeline: names.revision },
    { http: `PATCH /admin/${name}/:id/revisions/:revisionId`, pipeline: names.labelRevision },
    { http: `POST /admin/${name}/:id/revisions/:revisionId/restore`, pipeline: names.restoreRevision },
  ]
}

function judgedAsVersion(entries: readonly PresetEntry[], name: string): PresetEntry[] {
  const swap = (step: string): string =>
    step === `references.check:${name}` ||
    step === `site.indexPath:${name}` ||
    step.startsWith(`validate.check:${name}.`) ||
    step.startsWith(`validate.sanitize:${name}.`)
      ? `${step}?origin=revision`
      : step
  return entries.map((entry): PresetEntry =>
    isAtomicGroup(entry) ? { atomic: entry.atomic.map(swap) } : typeof entry === 'string' ? swap(entry) : entry,
  )
}

function restorePipeline(name: string, update: readonly PresetEntry[], migrate: boolean): PresetEntry[] {
  const { singular, event } = collectionNames(name)
  const updated = `events.emit:${event}.updated`
  if (lastStepOf(update) !== updated) {
    throw new Error(`preset: feature "revisions" expects pipeline "update${singular}" to end with "${updated}"`)
  }
  const head: PresetEntry[] = [
    'authn.requireUser',
    `authz.require:${name}.write`,
    `revisions.restore:${name}`,
    ...(migrate ? [`migrations.upgrade:${name}`] : []),
  ]
  const tail: PresetEntry[] = ['revisions.reportRestore', `events.emit:${event}.restored`]
  return [
    ...head,
    ...judgedAsVersion(
      entriesWithout(`update${singular}`, update, ['authn.requireUser', `authz.require:${name}.write`, updated]),
      name,
    ),
    ...tail,
  ]
}

export default function revisions(context: PresetContext): FeatureModule {
  const collections = context.collections ?? DEFAULT_COLLECTIONS
  const entries = revisionedCollections(collections)
  const copies = new Set(context.workingCopies ?? [])

  const pipelines: Record<string, PresetEntry<PresetStep>[]> = {
    [REVISIONS_PRUNE_PIPELINE]: ['revisions.prune'],
    [REVISIONS_REASSIGN_PIPELINE]: ['authn.verifyUser:result.reassignTo', 'revisions.reassignAuthor'],
    [REVISIONS_REASSIGN_RETRY_PIPELINE]: [
      'authn.requireUser',
      'authz.require:users.manage',
      'authn.requireAbsentUser',
      'authn.verifyUser:reassignTo',
      'revisions.reassignAuthor',
      `events.emit:${REVISIONS_REASSIGN_RETRIED_EVENT}`,
    ],
  }
  const patches: FeatureModule['patches'][number][] = []
  const triggers: TriggerConfig[] = [
    { http: 'POST /admin/users/:id/revisions/reassign', pipeline: REVISIONS_REASSIGN_RETRY_PIPELINE },
    { event: 'user.deleted', pipeline: REVISIONS_REASSIGN_PIPELINE },
  ]

  for (const [name, model] of entries) {
    const { singular } = collectionNames(name)
    const names = revisionPipelineNames(name)
    pipelines[names.revisions] = ['authn.requireUser', `authz.require:${name}.manage`, `revisions.list:${name}`]
    pipelines[names.revision] = ['authn.requireUser', `authz.require:${name}.manage`, `revisions.read:${name}`]
    pipelines[names.labelRevision] = ['authn.requireUser', `authz.require:${name}.write`, `revisions.label:${name}`]
    patches.push(
      {
        pipeline: `create${singular}`,
        steps: [`revisions.record:${name}`],
        at: 'after',
        anchor: `content.create:${name}`,
      },
      {
        pipeline: `update${singular}`,
        steps: [`revisions.record:${name}`],
        at: 'after',
        anchor: `content.update:${name}`,
      },
    )
    if (context.trashEnabled !== true)
      patches.push({
        pipeline: `delete${singular}`,
        steps: [`revisions.remove:${name}`],
        at: 'after',
        anchor: `content.remove:${name}`,
      })
    if (hasLocalizedField(model) && context.trashEnabled !== true) {
      patches.push({
        pipeline: `delete${singular}Translation`,
        steps: [`revisions.removeTranslation:${name}`],
        at: 'after',
        anchor: `content.removeTranslation:${name}`,
      })
    }
    triggers.push(...revisionTriggers(name))
    if (copies.has(name)) {
      patches.push(...workingCopyPatches(name))
      triggers.push(...workingCopyTriggers(name))
    }
  }

  return {
    modules: [REVISIONS_MODULE],
    pipelines,
    patches,
    triggers,
    derive: (composed) => {
      const derived: Record<string, PresetEntry[]> = {}
      for (const [name] of entries) {
        const update = composed[`update${collectionNames(name).singular}`]
        if (update === undefined) continue
        derived[revisionPipelineNames(name).restoreRevision] = restorePipeline(
          name,
          update,
          context.migrateOnRestore === true,
        )
        if (copies.has(name))
          Object.assign(
            derived,
            workingCopyPipelines(context, name, update, composed[`listAll${collectionNames(name).plural}`]),
          )
      }
      return derived
    },
  }
}
