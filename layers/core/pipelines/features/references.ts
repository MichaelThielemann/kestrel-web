import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../../module-registry'
import { SETTINGS_PIPELINES, type PresetContext } from '../base'
import { isRoutedCollection } from '../capabilities'
import { collectionNames, DEFAULT_COLLECTIONS, hasLocalizedField, isGenericCollection } from '../collections'
import type { CollectionModel } from '../collections'
import { ATOMIC_END } from '../compose'
import type { PresetEntry } from '../compose'
import { routedPipelineNames } from '../delivery-names'
import type { FeatureModule } from '../index'
import { MEDIA_PURGE_BY_HAND_PIPELINES, MEDIA_PURGE_PIPELINES, MEDIA_TRASH_PIPELINES } from '../media-trash'

function collectionReferences(collections: Record<string, CollectionModel>): {
  pipelines: Record<string, PresetEntry<PresetStep>[]>
  patches: FeatureModule['patches'][number][]
  triggers: TriggerConfig[]
} {
  const pipelines: Record<string, PresetEntry<PresetStep>[]> = {}
  const patches: FeatureModule['patches'][number][] = []
  const triggers: TriggerConfig[] = []
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name) || model.kind !== 'single') continue
    const { plural } = collectionNames(name)
    patches.push(
      { pipeline: `set${plural}`, steps: [`references.check:${name}`], at: 'before', anchor: `content.set:${name}` },
      { pipeline: `set${plural}`, steps: [`references.index:${name}`], at: 'before', anchor: ATOMIC_END },
    )
  }
  if ('settings' in collections) {
    patches.push(
      {
        pipeline: SETTINGS_PIPELINES.set,
        steps: ['references.check:settings'],
        at: 'before',
        anchor: 'content.set:settings',
      },
      { pipeline: SETTINGS_PIPELINES.set, steps: ['references.index:settings'], at: 'before', anchor: ATOMIC_END },
    )
  }
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name) || name === 'pages' || model.kind !== 'multi') continue
    const names = routedPipelineNames(name)
    const { singular } = collectionNames(name)
    pipelines[names.referrers] = ['authn.requireUser', `authz.require:${name}.manage`, `references.referrers:${name}`]
    pipelines[names.referrersMany] = [
      'authn.requireUser',
      `authz.require:${name}.manage`,
      `references.referrersMany:${name}`,
    ]
    triggers.push(
      { http: `GET /admin/references/to/${name}`, pipeline: names.referrersMany },
      { http: `GET /admin/references/to/${name}/:id`, pipeline: names.referrers },
    )
    patches.push(
      {
        pipeline: `create${singular}`,
        steps: [`references.check:${name}`],
        at: 'before',
        anchor: `content.create:${name}`,
      },
      { pipeline: `create${singular}`, steps: [`references.index:${name}`], at: 'before', anchor: ATOMIC_END },
      {
        pipeline: `update${singular}`,
        steps: [`references.check:${name}`],
        at: 'before',
        anchor: `content.update:${name}`,
      },
      { pipeline: `update${singular}`, steps: [`references.index:${name}`], at: 'before', anchor: ATOMIC_END },
      {
        pipeline: `delete${singular}`,
        steps: [`references.guard:${name}`],
        at: 'before',
        anchor: `content.remove:${name}`,
      },
      { pipeline: `delete${singular}`, steps: [`references.unindex:${name}`], at: 'before', anchor: ATOMIC_END },
    )
    if (hasLocalizedField(model))
      patches.push({
        pipeline: `delete${singular}Translation`,
        steps: [`references.index:${name}`],
        at: 'before',
        anchor: ATOMIC_END,
      })
  }
  return { pipelines, patches, triggers }
}

export const PAGE_REFERENCE_PIPELINES = { referrers: 'pageReferrers', referrersMany: 'pageReferrersMany' } as const

const MEDIA_REFERENCE_PIPELINES = { referrers: 'mediaReferrers', referrersMany: 'mediaReferrersMany' } as const

function translationRefusalSteps(
  pipelines: Record<string, PresetEntry[]>,
  triggers: readonly TriggerConfig[],
  target: string,
  routed: boolean,
): PresetStep[] {
  const deletedBy = triggers.find(
    (trigger) => 'http' in trigger && trigger.http === `DELETE /${target}/:id/translations/:locale`,
  )?.pipeline
  const entries = deletedBy === undefined ? undefined : pipelines[deletedBy]
  if (deletedBy === undefined || entries === undefined) return []
  const steps = entries.flatMap((entry) =>
    typeof entry === 'string' ? [entry] : 'atomic' in entry ? entry.atomic : [],
  )
  const runs = (name: string): boolean => steps.some((step) => typeof step === 'string' && step.split('?')[0] === name)
  if (!runs(`content.removeTranslation:${target}`)) return []
  return [
    `content.translationRefusals:${target}?deletedBy=${deletedBy}`,
    ...(runs(`workflow.guard:${target}`)
      ? [`workflow.translationRefusals:${target}?deletedBy=${deletedBy}` as const]
      : []),
    ...(routed && runs(`site.indexPath:${target}`)
      ? [`site.translationRefusals:${target}?deletedBy=${deletedBy}` as const]
      : []),
  ]
}

/**
 * The preset's referrer pipelines with the delete each one speaks for: the pipeline of the collection's
 * `DELETE /<collection>/:id` trigger as `?deletedBy=`, and after it `site.refusals` for a routed collection.
 * The pipeline that answers one entry also says what removing one of its translations would be refused for.
 * A collection without such a trigger gets no `refusals` in its answer; an overridden referrer pipeline is left
 * as written.
 */
export function withDeleteRefusals(
  pipelines: Record<string, PresetEntry[]>,
  triggers: readonly TriggerConfig[],
  collections: Record<string, CollectionModel>,
  overridden: ReadonlySet<string>,
): Record<string, PresetEntry[]> {
  const result = { ...pipelines }
  const targets: [string, boolean][] = [['media', false]]
  for (const [name, model] of Object.entries(collections)) {
    if (model.kind === 'multi' && (name === 'pages' || isGenericCollection(name)))
      targets.push([name, isRoutedCollection(name, model)])
  }
  for (const [target, routed] of targets) {
    const deletedBy = triggers.find(
      (trigger) => 'http' in trigger && trigger.http === `DELETE /${target}/:id`,
    )?.pipeline
    const names =
      target === 'pages'
        ? PAGE_REFERENCE_PIPELINES
        : target === 'media'
          ? MEDIA_REFERENCE_PIPELINES
          : routedPipelineNames(target)
    for (const [name, step] of [
      [names.referrers, `references.referrers:${target}`],
      [names.referrersMany, `references.referrersMany:${target}`],
    ] as const) {
      const entries = result[name]
      if (entries === undefined || overridden.has(name)) continue
      const whole =
        deletedBy === undefined
          ? [step]
          : [`${step}?deletedBy=${deletedBy}`, ...(routed ? [`site.refusals:${target}?deletedBy=${deletedBy}`] : [])]
      const translation = name === names.referrers ? translationRefusalSteps(pipelines, triggers, target, routed) : []
      result[name] = entries.flatMap((entry) => (entry === step ? [...whole, ...translation] : [entry]))
    }
  }
  return result
}

const recheckMedia = (
  pipeline: string,
  anchor: PresetStep = 'events.emit:media.deleted',
): FeatureModule['patches'][number] => ({ pipeline, steps: ['references.recheck:media'], at: 'before', anchor })

function trashPatches(): FeatureModule['patches'] {
  return [
    recheckMedia(MEDIA_TRASH_PIPELINES.trash, 'events.emit:media.trashed'),
    recheckMedia(MEDIA_TRASH_PIPELINES.trashFolder, 'events.emit:media.trashed'),
    recheckMedia(MEDIA_TRASH_PIPELINES.restore, 'events.emit:media.restored'),
    recheckMedia(MEDIA_TRASH_PIPELINES.purgeItem),
    ...MEDIA_PURGE_PIPELINES.map((pipeline) => recheckMedia(pipeline)),
    ...MEDIA_PURGE_BY_HAND_PIPELINES.map((pipeline): FeatureModule['patches'][number] => ({
      pipeline,
      steps: ['references.dropReferenced:media'],
      at: 'before',
      anchor: 'media.purge',
    })),
    {
      pipeline: MEDIA_TRASH_PIPELINES.purgeItem,
      steps: ['references.guard:media'],
      at: 'before',
      anchor: 'media.removeTrashed',
    },
  ]
}

export default function references(context: PresetContext): FeatureModule {
  const translationPatches: FeatureModule['patches'] = context.pagesTranslatable
    ? [{ pipeline: 'deletePageTranslation', steps: ['references.index:pages'], at: 'before', anchor: ATOMIC_END }]
    : []
  const mounted = collectionReferences(context.collections ?? DEFAULT_COLLECTIONS)
  return {
    modules: ['@michaelthielemann/kestrel-references-default'],
    triggers: mounted.triggers,
    pipelines: {
      ...mounted.pipelines,
      brokenReferences: ['authn.requireUser', 'authz.require:pages.manage', 'references.report'],
      [PAGE_REFERENCE_PIPELINES.referrers]: [
        'authn.requireUser',
        'authz.require:pages.manage',
        'references.referrers:pages',
      ],
      [PAGE_REFERENCE_PIPELINES.referrersMany]: [
        'authn.requireUser',
        'authz.require:pages.manage',
        'references.referrersMany:pages',
      ],
      [MEDIA_REFERENCE_PIPELINES.referrers]: [
        'authn.requireUser',
        'authz.require:pages.manage',
        'references.referrers:media',
      ],
      [MEDIA_REFERENCE_PIPELINES.referrersMany]: [
        'authn.requireUser',
        'authz.require:pages.manage',
        'references.referrersMany:media',
      ],
      rebuildReferences: ['authn.requireUser', 'authz.require:system.manage', 'references.rebuild'],
      scanReferences: ['references.scan'],
      referencesReportScope: ['authn.requireUser', 'references.reportScope'],
    },
    patches: [
      { pipeline: 'createPage', steps: ['references.check:pages'], at: 'before', anchor: 'content.create:pages' },
      { pipeline: 'createPage', steps: ['references.index:pages'], at: 'before', anchor: ATOMIC_END },
      { pipeline: 'updatePage', steps: ['references.check:pages'], at: 'before', anchor: 'content.update:pages' },
      { pipeline: 'updatePage', steps: ['references.index:pages'], at: 'before', anchor: ATOMIC_END },
      { pipeline: 'deletePage', steps: ['references.guard:pages'], at: 'before', anchor: 'content.remove:pages' },
      { pipeline: 'deletePage', steps: ['references.unindex:pages'], at: 'before', anchor: ATOMIC_END },
      { pipeline: 'deleteMedia', steps: ['references.guard:media'], at: 'before', anchor: 'media.remove' },
      {
        pipeline: 'deleteMediaFolder',
        steps: ['references.guardAll:media'],
        at: 'before',
        anchor: 'media.removeFolder',
      },
      recheckMedia('deleteMedia'),
      recheckMedia('deleteMediaFolder'),
      ...(context.mediaTrash === true ? trashPatches() : []),
      ...translationPatches,
      ...mounted.patches,
    ],
  }
}
