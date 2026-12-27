import { REQUIRE_RECENT_AUTH, type PresetContext } from '../base'
import type { FeatureModule } from '../index'

/** Emitted after `replicationRestore` prepared a restore, when the `audit` feature records changes. */
export const RESTORE_PREPARED_EVENT = 'replication.restorePrepared'

export default function replication({ auditChanges }: PresetContext): FeatureModule {
  return {
    modules: ['@michaelthielemann/kestrel-replication-sqlite'],
    pipelines: {
      replicate: ['replication.sync'],
      replicationStatus: ['authn.requireUser', 'authz.require:system.manage', 'replication.readStatus'],
      replicationPoints: ['authn.requireUser', 'authz.require:system.manage', 'replication.listPoints'],
      replicationSnapshot: ['authn.requireUser', 'authz.require:system.manage', 'replication.snapshot'],
      replicationRestore: [
        'authn.requireUser',
        'authz.require:system.manage',
        REQUIRE_RECENT_AUTH,
        'replication.prepareRestore',
        ...(auditChanges === true ? [`events.emit:${RESTORE_PREPARED_EVENT}` as const] : []),
      ],
    },
    patches: [],
  }
}
