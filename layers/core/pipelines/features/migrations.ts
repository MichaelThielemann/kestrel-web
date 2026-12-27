import type { PresetStep } from '../../module-registry'
import type { PresetContext } from '../base'
import { DEFAULT_COLLECTIONS } from '../collections'
import type { Patch } from '../compose'
import type { Feature, FeatureModule } from '../index'
import {
  PATH_PIPELINES,
  REBUILD_AFTER_MIGRATIONS_TRIGGER,
  rebuildAfterMigrationsPipeline,
  routedCollections,
} from '../paths'
import { REQUEST_INDEXES_STEP } from './delivery'

export const REBUILD_INDEXES_AFTER_MIGRATIONS = 'rebuildIndexesAfterMigrations'
export const MIGRATIONS_APPLIED_EVENT = 'migrations.applied'

function indexRebuildSteps({ referencesIndexed, linksIndexed }: PresetContext): PresetStep[] {
  return [
    ...(referencesIndexed === true ? (['references.rebuild', 'references.scan'] as const) : []),
    ...(linksIndexed === true ? (['links.rebuild'] as const) : []),
  ]
}

export default function migrations(context: PresetContext): FeatureModule {
  const models = context.collections ?? DEFAULT_COLLECTIONS
  const indexSteps = indexRebuildSteps(context)
  const indexes = indexSteps.length > 0
  const routed = 'pages' in models
  const rerender: Patch<Feature, PresetStep>[] = routed
    ? [
        {
          pipeline: PATH_PIPELINES.rebuildAfterMigrations,
          steps: [
            ...routedCollections(models).map((name): PresetStep => `delivery.markAll:${name}`),
            REQUEST_INDEXES_STEP,
          ],
          when: 'delivery',
          at: 'end',
        },
      ]
    : []
  return {
    modules: ['@michaelthielemann/kestrel-migrations-default'],
    pipelines: {
      listMigrations: ['authn.requireUser', 'authz.require:migrations.manage', 'migrations.list'],
      applyMigrations: ['authn.requireUser', 'authz.require:migrations.manage', 'migrations.apply'],
      ...(routed ? rebuildAfterMigrationsPipeline() : {}),
      ...(indexes ? { [REBUILD_INDEXES_AFTER_MIGRATIONS]: indexSteps } : {}),
    },
    patches: rerender,
    triggers: [
      ...(routed ? [REBUILD_AFTER_MIGRATIONS_TRIGGER] : []),
      ...(indexes ? [{ event: MIGRATIONS_APPLIED_EVENT, pipeline: REBUILD_INDEXES_AFTER_MIGRATIONS }] : []),
    ],
  }
}
