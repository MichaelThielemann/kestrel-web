import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { OpsFacts } from '@michaelthielemann/kestrel-upgrade/plugin'
import { layerMigrationIds, layerMigrationPlan } from '../layer-migrations'
import { projectBlockSchema } from './blockBodyData'
import { loadSharedCollectionsUi, readSharedContentModel } from './load'

/**
 * The ids of the content migrations the layer itself brings to the project at `root`, which the block schema of every
 * Nuxt layer it extends and its content model call for, with or without the `migrations` feature; none for a root
 * without `shared/model.ts`. A Nuxt config, block or model that does not load rejects with the reason, so that the
 * ops report fails instead of leaving out ids a production start will refuse on.
 */
export async function layerMigrationIdsOf(root: string): Promise<string[]> {
  const model = await readSharedContentModel(root)
  const plan = layerMigrationPlan(
    model,
    await loadSharedCollectionsUi(root),
    await projectBlockSchema(root),
    (collection) => collection !== 'pages' && existsSync(join(root, 'schemas', `${collection}.body.json`)),
  )
  return layerMigrationIds(plan)
}

/** `facts` with the ids of the layer's own migrations after those of the project's migration files. */
export async function withLayerMigrationIds(facts: OpsFacts, root: string): Promise<OpsFacts> {
  const own = await layerMigrationIdsOf(root)
  if (own.length === 0) return facts
  return { ...facts, contentMigrations: [...(facts.contentMigrations ?? []), ...own] }
}
