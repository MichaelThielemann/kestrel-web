import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../../module-registry'
import type { PresetContext } from '../base'
import { DEFAULT_COLLECTIONS } from '../collections'
import type { FeatureModule } from '../index'
import { BULK_FINISHED_EVENT, BULK_MODULE } from '../bulk'
import { MFA_MODULE, SECOND_FACTOR_RESET_EVENT } from './mfa'
import { TRANSFER_FAILED_EVENT, TRANSFER_FINISHED_EVENT, TRANSFER_MODULE } from '../transfer'
import {
  EMIT_DUE_PIPELINE,
  resolveWorkflowDefinitions,
  WORKFLOW_MISSED_EVENT,
  WORKFLOW_MODULE,
  workflowPipelineNames,
} from '../workflow'

export const INBOX_MODULE = '@michaelthielemann/kestrel-inbox-default'
export const INBOX_PRUNE_PIPELINE = 'pruneInbox'
export const INBOX_REMOVE_USER_PIPELINE = 'removeUserInbox'

/** The routes of the `inbox` feature: the signed-in user's own messages, behind sign-in and a role, never behind a permission. */
export const INBOX_ROUTES = ['inboxMessages', 'inboxUnread', 'markInboxRead', 'removeInboxMessages'] as const

export type InboxSource = {
  /** The message type stored, which the admin words under `inbox.type.<type>`. */
  type: string
  /** The event the message comes from. */
  event: string
  /** The pipeline the event runs. */
  pipeline: string
  /** The `inbox.deliver` step: the recipient and the parameters kept. */
  step: PresetStep
  /** The module whose presence composes the source; the account events need none. */
  module?: string
}

/** Every event the feature turns into a message: only changes by others to the user's own account, the user's own finished or failed transfers, and the user's own bulk jobs that failed in part or were stopped. */
export const INBOX_SOURCES: readonly InboxSource[] = [
  {
    type: 'account.passwordSet',
    event: 'user.passwordSet',
    pipeline: 'inboxPasswordSet',
    step: 'inbox.deliver:account.passwordSet?to=id&unlessActor=true',
  },
  {
    type: 'account.updated',
    event: 'user.updated',
    pipeline: 'inboxAccountUpdated',
    step: 'inbox.deliver:account.updated?to=id&unlessActor=true',
  },
  {
    type: 'account.secondFactorReset',
    event: SECOND_FACTOR_RESET_EVENT,
    pipeline: 'inboxSecondFactorReset',
    step: 'inbox.deliver:account.secondFactorReset?to=id&unlessActor=true',
    module: MFA_MODULE,
  },
  {
    type: 'transfer.finished',
    event: TRANSFER_FINISHED_EVENT,
    pipeline: 'inboxTransferFinished',
    step: 'inbox.deliver:transfer.finished?to=userId&params=kind,jobId,failed',
    module: TRANSFER_MODULE,
  },
  {
    type: 'transfer.failed',
    event: TRANSFER_FAILED_EVENT,
    pipeline: 'inboxTransferFailed',
    step: 'inbox.deliver:transfer.failed?to=userId&params=kind,jobId',
    module: TRANSFER_MODULE,
  },
  {
    type: 'bulk.finished',
    event: BULK_FINISHED_EVENT,
    pipeline: 'inboxBulkFinished',
    step: 'inbox.deliver:bulk.finished?to=userId&params=action,collection,jobId,state,failed',
    module: BULK_MODULE,
  },
]

/** The sources composed when `modules` holds the modules they need. */
export function inboxSources(modules: readonly { use: string }[] | undefined): InboxSource[] {
  return INBOX_SOURCES.filter(
    (source) => source.module === undefined || modules?.some((entry) => entry.use === source.module) === true,
  )
}

const MISSED_PARAMS =
  'collection,id,locale,transition,plannedAt,blocked.code,blocked.details.locale,blocked.details.total,blocked.details.latenessSeconds'

/**
 * The message types the `inbox-default` entry has to allow so every source composed for `modules` boots. With
 * `features`, the type of a planned step that was not run is left out while the `workflow` feature is off.
 */
export function inboxTypes(modules: readonly { use: string }[] | undefined, features?: readonly string[]): string[] {
  const types = inboxSources(modules).map((source) => source.type)
  const planned =
    modules?.some((entry) => entry.use === WORKFLOW_MODULE) === true && features?.includes('workflow') !== false
  return planned ? [...types, WORKFLOW_MISSED_EVENT] : types
}

function workflowCollectionsOf(context: PresetContext): string[] {
  if (context.workflowEnabled !== true) return []
  const resolved = resolveWorkflowDefinitions(context.modules ?? [], context.collections ?? DEFAULT_COLLECTIONS)
  return resolved !== undefined && 'definitions' in resolved ? Object.keys(resolved.definitions) : []
}

function missedSteps(collection: string): PresetStep[] {
  return [
    `workflow.loadMissed:${collection}`,
    `authn.checkRecipient:userId?permission=${collection}.manage`,
    `inbox.deliver:${WORKFLOW_MISSED_EVENT}?to=userId&params=${MISSED_PARAMS}`,
  ]
}

export default function inbox(context: PresetContext): FeatureModule {
  const own: PresetStep[] = ['authn.requireUser']
  const sources = inboxSources(context.modules)
  const planned = workflowCollectionsOf(context).map((collection) => ({
    collection,
    pipeline: workflowPipelineNames(collection).missed,
  }))
  const triggers: TriggerConfig[] = [
    { http: 'GET /admin/inbox', pipeline: 'inboxMessages' },
    { http: 'GET /admin/inbox/unread', pipeline: 'inboxUnread' },
    { http: 'POST /admin/inbox/read', pipeline: 'markInboxRead' },
    { http: 'POST /admin/inbox/remove', pipeline: 'removeInboxMessages' },
    { event: 'user.deleted', pipeline: INBOX_REMOVE_USER_PIPELINE },
    { cron: '20 4 * * *', pipeline: INBOX_PRUNE_PIPELINE },
    ...sources.map((source): TriggerConfig => ({ event: source.event, pipeline: source.pipeline })),
    ...planned.map(({ pipeline }): TriggerConfig => ({ event: WORKFLOW_MISSED_EVENT, pipeline })),
  ]
  return {
    modules: [INBOX_MODULE],
    pipelines: {
      inboxMessages: [...own, 'inbox.list'],
      inboxUnread: [...own, 'inbox.unread'],
      markInboxRead: [...own, 'inbox.markRead'],
      removeInboxMessages: [...own, 'inbox.remove'],
      [INBOX_REMOVE_USER_PIPELINE]: ['inbox.removeUser'],
      [INBOX_PRUNE_PIPELINE]: ['inbox.prune'],
      ...Object.fromEntries(sources.map((source) => [source.pipeline, [source.step]])),
      ...Object.fromEntries(planned.map(({ collection, pipeline }) => [pipeline, missedSteps(collection)])),
    },
    patches:
      planned.length === 0
        ? []
        : [
            {
              pipeline: EMIT_DUE_PIPELINE,
              steps: ['workflow.emitMissed'],
              when: 'workflow',
              at: 'after',
              anchor: 'workflow.emitDue',
            },
          ],
    triggers,
  }
}
