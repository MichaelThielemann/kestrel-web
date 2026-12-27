import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import type { Finding, Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { docsAnchor, presetOptionsCast } from './ruleHelpers'

const RULE = 'preset/migrate-on-restore'
const RESTORE_PIPELINE = /^restore[A-Z]\w*Revision$/
const MIGRATE_STEP = 'migrations.upgrade:'

/**
 * A revision restore that runs `migrations.upgrade` while the preset leaves `migrateOnRestore` unset. The option is
 * on by default since 4.0.0, so a restore now migrates a revision recorded before a migration, and an `up` that
 * throws on the old shape fails it with `MIGRATION_FAILED`. Information only: `migrateOnRestore: false` restores
 * the earlier behaviour.
 */
export const migrateOnRestoreRule: Rule = {
  id: RULE,
  since: '4.0.0',
  check(ctx) {
    const options = presetOptionsCast(ctx)
    if (options === undefined || options.migrateOnRestore !== undefined) return []
    const migrating = ctx.project.input.pipelines.filter(
      (pipeline) =>
        RESTORE_PIPELINE.test(pipeline.name) &&
        pipelineSteps(pipeline.steps).some((step) => step.startsWith(MIGRATE_STEP)),
    )
    if (migrating.length === 0) return []
    const finding: Finding = {
      id: RULE,
      rule: RULE,
      severity: 'info',
      tier: 'source',
      where: { pipeline: migrating[0]?.name ?? '' },
      message: `${migrating.map((pipeline) => `"${pipeline.name}"`).join(', ')} now run${migrating.length === 1 ? 's' : ''} migrations.upgrade after the restore, because migrateOnRestore is on by default: a revision recorded before a migration is stored in the migrated shape, and an up that throws on the old shape fails the restore with MIGRATION_FAILED`,
      suggestion:
        'check that every migration of the project can run on an older revision, or set migrateOnRestore: false in definePreset() to keep the earlier behaviour',
      fix: { kind: 'none' },
      docs: docsAnchor('preset-migrate-on-restore'),
    }
    return [finding]
  },
}
