import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../../module-registry'
import { REQUIRE_RECENT_AUTH, type PresetContext, type PresetModuleEntry } from '../base'
import type { FeatureModule } from '../index'
import { collectionNames, DEFAULT_COLLECTIONS, hasLocalizedField } from '../collections'
import { MFA_MODULE, SECOND_FACTOR_RESET_EVENT } from './mfa'
import { MIGRATIONS_APPLIED_EVENT } from './migrations'
import { REDIRECTS_AUTO_REMOVED_EVENT, REDIRECTS_UPDATED_EVENT } from './redirects'
import { RESTORE_PREPARED_EVENT } from './replication'
import { REVISIONS_MODULE, REVISIONS_REASSIGN_RETRIED_EVENT } from './revisions'
import { TRANSFER_AUDITED_EVENTS, TRANSFER_FAILED_EVENT, TRANSFER_FINISHED_EVENT, TRANSFER_MODULE } from '../transfer'

export const AUDIT_MODULE = '@michaelthielemann/kestrel-audit-persistence'
export const AUDIT_ANONYMIZE_RETRIED_EVENT = 'user.auditAnonymizeRetried'
export const AUDIT_REPAIRS_PIPELINE = 'auditUserRepairs'
export const AUDIT_PRUNE_PIPELINE = 'pruneAudit'
export const AUDIT_TRANSFERS_PIPELINE = 'auditTransfers'
export const AUDIT_FINISHED_TRANSFERS_PIPELINE = 'auditFinishedTransfers'
export const AUDIT_RETENTION_KEY = 'retentionDays'

/** The account events the `auditUsers` pipeline records: who changed which user, and how. */
export const AUDITED_USER_EVENTS = [
  'user.created',
  'user.updated',
  'user.deactivated',
  'user.activated',
  'user.passwordSet',
  'user.passwordChanged',
] as const

/**
 * The pipelines that record changes which cannot be taken back or concern the whole site, one per kind, so a
 * project leaves a kind out with `exclude`: deleting content or a translation, deleting media (or moving it to
 * the trash), saving the settings, changing redirects, preparing a restore and applying migrations. They exist
 * only with `audit: { recordChanges: true }`.
 */
export const AUDIT_CHANGE_PIPELINES = {
  contentDeletions: 'auditContentDeletions',
  mediaDeletions: 'auditMediaDeletions',
  settings: 'auditSettings',
  redirects: 'auditRedirects',
  restore: 'auditRestore',
  migrations: 'auditMigrations',
} as const

function changeTriggers(context: PresetContext): TriggerConfig[] {
  const models = context.collections ?? DEFAULT_COLLECTIONS
  const on = (pipeline: string, events: readonly string[]): TriggerConfig[] =>
    events.map((event) => ({ event, pipeline }))
  const contentEvents = Object.entries(models)
    .filter(([, model]) => model.kind === 'multi')
    .flatMap(([name, model]) => {
      const { event } = collectionNames(name)
      return hasLocalizedField(model) ? [`${event}.deleted`, `${event}.translationRemoved`] : [`${event}.deleted`]
    })
  return [
    ...on(AUDIT_CHANGE_PIPELINES.contentDeletions, contentEvents),
    ...on(
      AUDIT_CHANGE_PIPELINES.mediaDeletions,
      context.mediaTrash === true ? ['media.deleted', 'media.trashed'] : ['media.deleted'],
    ),
    ...on(AUDIT_CHANGE_PIPELINES.settings, ['settings.updated']),
    ...(context.redirectsEnabled === true
      ? on(
          AUDIT_CHANGE_PIPELINES.redirects,
          'pages' in models ? [REDIRECTS_UPDATED_EVENT, REDIRECTS_AUTO_REMOVED_EVENT] : [REDIRECTS_UPDATED_EVENT],
        )
      : []),
    ...(context.replicationEnabled === true ? on(AUDIT_CHANGE_PIPELINES.restore, [RESTORE_PREPARED_EVENT]) : []),
    ...(context.migrationsEnabled === true ? on(AUDIT_CHANGE_PIPELINES.migrations, [MIGRATIONS_APPLIED_EVENT]) : []),
  ]
}

function hasRetention(modules: readonly PresetModuleEntry[] | undefined): boolean {
  const entry = modules?.find((candidate) => candidate.use === AUDIT_MODULE)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  if (typeof config !== 'object' || config === null || !(AUDIT_RETENTION_KEY in config)) return false
  const value: unknown = Reflect.get(config, AUDIT_RETENTION_KEY)
  return typeof value === 'number'
}

export default function audit(context: PresetContext): FeatureModule {
  const pipelines: Record<string, PresetStep[]> = {
    auditAuth: ['audit.record'],
    auditUsers: ['audit.record'],
    [AUDIT_REPAIRS_PIPELINE]: ['audit.recordActor'],
    anonymizeAuditUser: ['audit.anonymize'],
    retryAnonymizeAuditUser: [
      'authn.requireUser',
      'authz.require:users.manage',
      REQUIRE_RECENT_AUTH,
      'authn.requireAbsentUser',
      'audit.anonymize',
      `events.emit:${AUDIT_ANONYMIZE_RETRIED_EVENT}`,
    ],
  }
  const revisionsWired = context.modules?.some((entry) => entry.use === REVISIONS_MODULE) === true
  const triggers: TriggerConfig[] = [
    { http: 'POST /admin/users/:id/audit/anonymize', pipeline: 'retryAnonymizeAuditUser' },
    { event: 'user.deleted', pipeline: 'anonymizeAuditUser' },
    { event: AUDIT_ANONYMIZE_RETRIED_EVENT, pipeline: AUDIT_REPAIRS_PIPELINE },
    ...(revisionsWired ? [{ event: REVISIONS_REASSIGN_RETRIED_EVENT, pipeline: AUDIT_REPAIRS_PIPELINE }] : []),
    ...AUDITED_USER_EVENTS.map((event): TriggerConfig => ({ event, pipeline: 'auditUsers' })),
    ...(context.modules?.some((entry) => entry.use === MFA_MODULE) === true
      ? [{ event: SECOND_FACTOR_RESET_EVENT, pipeline: 'auditUsers' }]
      : []),
  ]
  if (context.modules?.some((entry) => entry.use === TRANSFER_MODULE) === true) {
    pipelines[AUDIT_TRANSFERS_PIPELINE] = ['audit.record']
    pipelines[AUDIT_FINISHED_TRANSFERS_PIPELINE] = ['audit.recordModuleEvent:userId']
    triggers.push(
      ...TRANSFER_AUDITED_EVENTS.map((event): TriggerConfig => ({ event, pipeline: AUDIT_TRANSFERS_PIPELINE })),
      { event: TRANSFER_FINISHED_EVENT, pipeline: AUDIT_FINISHED_TRANSFERS_PIPELINE },
    )
    if (context.auditTransferFailures === true)
      triggers.push({ event: TRANSFER_FAILED_EVENT, pipeline: AUDIT_FINISHED_TRANSFERS_PIPELINE })
  }

  if (context.auditChanges === true) {
    for (const trigger of changeTriggers(context)) {
      pipelines[trigger.pipeline] ??= ['audit.recordAs:change']
      triggers.push(trigger)
    }
  }

  if (hasRetention(context.modules)) {
    pipelines[AUDIT_PRUNE_PIPELINE] = ['audit.prune']
    triggers.push({ cron: '45 4 * * *', pipeline: AUDIT_PRUNE_PIPELINE })
  }

  return { modules: [AUDIT_MODULE], pipelines, patches: [], triggers }
}
