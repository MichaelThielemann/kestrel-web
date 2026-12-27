import type {
  ApiErrorDetails,
  EventRelayStatus,
  EventsAbandonResult,
  EventsRetryAllResult,
  EventsRetryResult,
  ImagesJob,
  ImagesPruneResult,
  ImagesRetryFailedResult,
  ImagesStatus,
  MediaExportReport,
  MediaReconcileReport,
  MediaRepairPublicReport,
  MigrationsApplyResult,
  MigrationsDryRunResult,
  PublishAllReport,
  RebuildReport,
  ReplicationRestoreResult,
  ReplicationSnapshotRequest,
  ReplicationSnapshotResult,
  RetryStaleReport,
  UserDeleteResponse,
  UserReassignTarget,
} from '#kestrel-admin/types/api'
import { isUnworded, messageOf, withFix, withMessage, type DisplayText } from '../utils/display-text'
import { reasonText } from '../utils/reason-text'
import { defineAction, type ActionContext, type ActionStep } from '#kestrel-core/app/utils/actions'
import {
  answeredMessage,
  failureDisplay,
  isAnsweredRefusal,
  outcomeWords,
  type FailureTrace,
} from '../utils/api-failure'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import { humanizeSize } from '../utils/library'
import { pluralRule } from '../utils/validation-text'
import { staleCountText } from '../utils/stale-messages'
import { DEFAULT_MIN_PASSWORD_LENGTH } from '../utils/password-length'
import { correctName } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import { correctionText } from '../utils/corrections'
import { isTooLong, tooLongText } from '../utils/length-limits'
import { saidName } from '../utils/upload-names'
import { isNameTaken, unknownRolesMessage, userErrorMessage } from '../utils/user-errors'
import type { UserOperation } from '../utils/user-errors'
import { defineUiStep } from './define'
import { apiRequest } from './steps/api'
import { dialogConfirm, guardSelection } from './steps/guard'
import { accountFields, sayCorrections } from './steps/corrected'
import { FAILURE_TOAST_MS, opsBusy, toastFailure, withNote } from './steps/notify'
import { dataReload } from './steps/route'
import type { ApiCall, BusyPort, RefreshPort, WithDeps, Translate } from './types'

export interface PublishAllInput extends WithDeps {
  ops: BusyPort
  /** The collections besides pages whose documents are exported, each re-rendered through its own publish-all. */
  collections?: readonly string[]
}
export interface RetryStaleInput extends WithDeps {
  ops: BusyPort
}
export interface RerenderRecordInput extends WithDeps {
  ops: BusyPort
  collection: string
  id: string
}
export interface ExportMediaInput extends WithDeps {
  ops: BusyPort
}

export interface SnapshotInput extends WithDeps {
  ops: BusyPort
  onNotFound: () => void
  refresh: RefreshPort
  /** The newer generation the caller saw, `null` for none; omitted, the snapshot is taken whatever the replica holds. */
  expected?: string | null
  /** The replica holds another newer generation than `expected`, so nothing was written. */
  onNewer?: (newer: NewerGeneration) => void
}

/** A generation a start on an empty disk restores now and no longer does after a snapshot of this server. */
export interface NewerGeneration {
  generation: string
  at: number
  /** `other-process`, `placed-restore` or a value a later kestrel adds. */
  origin: string
}

function newerGenerationOf(details: ApiErrorDetails | undefined): NewerGeneration | null {
  const { generation, at, origin } = details ?? {}
  return typeof generation === 'string' && typeof at === 'number' && typeof origin === 'string'
    ? { generation, at, origin }
    : null
}

/** A restore point: a generation with an optional time inside it (omitted means its newest state), or a time alone. */
export type RestoreTarget = { generation: string; at?: number } | { at: number }

export interface RestoreInput extends WithDeps {
  confirmed: boolean
  point: RestoreTarget | null
  ops: BusyPort
  refresh: RefreshPort
}

export interface MigrationsDryRunInput extends WithDeps {
  ops: BusyPort
}

export interface MigrationsApplyInput extends WithDeps {
  confirmed: boolean
  ops: BusyPort
  refresh: RefreshPort
}

/** Where a refusal that belongs to the username field goes; without it the dialog's banner takes it. */
export interface UsernameFieldPort {
  fieldError?: (field: 'username', message: string) => void
}

/** What the field of the username corrects in it before the form is sent, for the success message; the action corrects a username that comes without. */
export interface CorrectedUsername {
  corrected?: string
}

export interface UserCreateInput extends WithDeps, UsernameFieldPort, CorrectedUsername {
  username: string
  password: string
  passwordConfirm: string
  /** Absent for an account that may not set the roles, and with none chosen. */
  roles?: string[]
  /** The shortest accepted password; 12 when absent. */
  minPasswordLength?: number
  ops: BusyPort
  refresh: RefreshPort
}

export interface UserToggleInput extends WithDeps {
  userId: string
  active: boolean
  ops: BusyPort
  refresh: RefreshPort
}

export interface UserSnapshot {
  username: string
  roles: readonly string[]
  active: boolean
}

export interface UserUpdateInput extends WithDeps, UsernameFieldPort, CorrectedUsername {
  userId: string
  username: string
  roles: readonly string[]
  active: boolean
  password: string
  passwordConfirm: string
  /** The shortest accepted new password; 12 when absent. */
  minPasswordLength?: number
  initial: UserSnapshot
  ops: BusyPort
  refresh: RefreshPort
}

export interface UserDeleteInput extends WithDeps {
  userId: string
  reassignTo: string | null
  confirmed: boolean
  ops: BusyPort
  refresh: RefreshPort
}

export interface UserDeleteOutcome {
  reassignTo: UserReassignTarget | null
  events: EventRelayStatus | null
}

export interface ReferencesRebuildInput extends WithDeps {
  ops: BusyPort
  refresh: RefreshPort
}

export interface LinksRebuildInput extends WithDeps {
  ops: BusyPort
  refresh: RefreshPort
}

export type PreviewPruneInput = WithDeps

export interface PrunePreview {
  sizes: string[]
  variants: number
}

export interface ImagesPruneInput extends WithDeps {
  sizes: readonly string[]
  confirmed: boolean
  ops: BusyPort
  refresh: RefreshPort
}

export interface ImagesRetryFailedInput extends WithDeps {
  variants: number
  confirmed: boolean
  ops: BusyPort
  refresh: RefreshPort
}

export interface MediaReconcileInput extends WithDeps {
  ops: BusyPort
}

export interface RepairPublicMediaInput extends WithDeps {
  ops: BusyPort
}

export interface MediaReconcileDeleteInput extends WithDeps {
  orphans: number
  confirmed: boolean
  ops: BusyPort
}

export interface DeclaredImageSize {
  name: string
  width: number
  height?: number
  fit: 'inside' | 'cover'
  format: 'webp'
  quality: number
}

export interface ImagesRegisterInput extends WithDeps {
  sizes: readonly DeclaredImageSize[]
  ops: BusyPort
  refresh: RefreshPort
}

export interface EventsRetryAllInput extends WithDeps {
  /** With `setError`, a failed retry is shown where it was confirmed instead of in a toast. */
  ops: BusyPort
  refresh: RefreshPort
  count: number
  /** Where the warning about dead events left out of the retry is shown; without it, nothing is shown. */
  notice?: (message: DisplayText) => void
}

export interface EventsRetryOneInput extends WithDeps {
  ops: BusyPort
  refresh: RefreshPort
  id: string
  /** The name of the event, which the refusal names. */
  event: string
  /** Where a refusal because the abandoned run is still going is shown; without it, a toast shows it. */
  notice?: (message: DisplayText) => void
}

export interface EventsAbandonInput extends WithDeps {
  /** A failure is shown where the abandon was confirmed, through `setError`, instead of in a toast. */
  ops: BusyPort
  refresh: RefreshPort
  id: string
}

type MarkedReport = Pick<PublishAllReport, 'marked'>

export const publishAll = defineAction<PublishAllInput, MarkedReport>({
  name: 'publishAll',
  exclusive: true,
  steps: [
    opsBusy<PublishAllInput, MarkedReport>(true),
    defineUiStep<PublishAllInput, MarkedReport>('api.request', async (ctx) => {
      const { deps, collections = [] } = ctx.input
      const routes = [
        deps.capabilities.route('publishAllPages'),
        ...collections
          .filter((name) => deps.capabilities.hasVerb(name, 'publishAll'))
          .map((name) => deps.capabilities.verbRoute(name, 'publishAll')),
      ]
      let marked = 0
      try {
        for (const route of routes) marked += (await deps.api<MarkedReport>(route)).marked
      } catch (e) {
        const err = toApiError(e)
        toastFailure(deps, answeredMessage(deps.t, err, deps.t('delivery.failed')), {
          ...err,
          outcome: outcomeWords(deps.t, 'publishAll'),
        })
        return ctx.fail(err.message || 'delivery.failed')
      }
      ctx.result = { marked }
      deps.toast.success(staleCountText(deps.t, 'queued', marked))
    }),
  ],
  always: [opsBusy<PublishAllInput, MarkedReport>(false)],
})

export const retryStale = defineAction<RetryStaleInput, RetryStaleReport>({
  name: 'retryStale',
  exclusive: true,
  steps: [
    opsBusy<RetryStaleInput, RetryStaleReport>(true),
    apiRequest<RetryStaleInput, RetryStaleReport, RetryStaleReport>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('retryStalePages'),
        outcome: outcomeWords(ctx.input.deps.t, 'renderRetry'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(staleCountText(ctx.input.deps.t, 'retried', value.retried))
      },
      onError: (ctx, err) => {
        toastFailure(ctx.input.deps, answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('delivery.failed')), err)
        ctx.fail(err.message || 'delivery.failed')
      },
    }),
  ],
  always: [opsBusy<RetryStaleInput, RetryStaleReport>(false)],
})

/** Renders the page of one record again within the request; how it went is in the record's delivery status. */
export const rerenderRecord = defineAction<RerenderRecordInput>({
  name: 'rerenderRecord',
  exclusive: true,
  steps: [
    opsBusy<RerenderRecordInput>(true),
    apiRequest<RerenderRecordInput>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'rerender', { id: ctx.input.id }),
        outcome: outcomeWords(ctx.input.deps.t, 'rerender'),
      }),
      onSuccess: () => undefined,
      onError: (ctx, err) => {
        toastFailure(ctx.input.deps, answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('delivery.failed')), err)
        ctx.fail(err.message || 'delivery.failed')
      },
    }),
  ],
  always: [opsBusy<RerenderRecordInput>(false)],
})

export const exportMedia = defineAction<ExportMediaInput, MediaExportReport>({
  name: 'exportMedia',
  exclusive: true,
  steps: [
    opsBusy<ExportMediaInput, MediaExportReport>(true),
    apiRequest<ExportMediaInput, MediaExportReport, MediaExportReport>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('exportMedia'),
        outcome: outcomeWords(ctx.input.deps.t, 'filesExport'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t(`delivery.exportDone_${pluralRule(ctx.input.deps.lang?.(), value.variants.written)}`, {
            written: value.written,
            skipped: value.skipped,
            missing: value.missing,
            conflicts: value.conflicts,
            variantsWritten: value.variants.written,
            variantsSkipped: value.variants.skipped,
          }),
        )
      },
      onError: (ctx, err) => {
        toastFailure(
          ctx.input.deps,
          answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('delivery.exportFailed')),
          err,
        )
        ctx.fail(err.message || 'delivery.exportFailed')
      },
    }),
  ],
  always: [opsBusy<ExportMediaInput, MediaExportReport>(false)],
})

export const replicationSnapshot = defineAction<SnapshotInput, ReplicationSnapshotResult>({
  name: 'replicationSnapshot',
  exclusive: true,
  steps: [
    opsBusy<SnapshotInput, ReplicationSnapshotResult>(true),
    apiRequest<SnapshotInput, ReplicationSnapshotResult, ReplicationSnapshotResult>('api.request', {
      call: (ctx) => {
        const route = ctx.input.deps.capabilities.route('replicationSnapshot')
        const outcome = outcomeWords(ctx.input.deps.t, 'snapshot')
        const { expected } = ctx.input
        return expected === undefined
          ? { route, outcome }
          : { route, outcome, body: { expectedNewerGeneration: expected } satisfies ReplicationSnapshotRequest }
      },
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t('replication.snapshotDone', { bytes: humanizeSize(value.bytes, ctx.input.deps.lang?.()) }),
        )
      },
      onError: (ctx, err) => {
        const newer = err.code === 'NEWER_GENERATION' && ctx.input.onNewer ? newerGenerationOf(err.details) : null
        if (newer !== null) ctx.input.onNewer?.(newer)
        else if (err.code === 'NOT_FOUND') ctx.input.onNotFound()
        else
          toastFailure(
            ctx.input.deps,
            answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('replication.snapshotFailed')),
            err,
          )
        ctx.fail(err.message || 'replication.snapshotFailed')
      },
    }),
    dataReload<SnapshotInput, ReplicationSnapshotResult>(),
  ],
  always: [opsBusy<SnapshotInput, ReplicationSnapshotResult>(false)],
})

export const replicationRestore = defineAction<RestoreInput, ReplicationRestoreResult>({
  name: 'replicationRestore',
  exclusive: true,
  steps: [
    dialogConfirm<RestoreInput, ReplicationRestoreResult>((ctx) => ctx.input.confirmed && ctx.input.point !== null),
    opsBusy<RestoreInput, ReplicationRestoreResult>(true),
    apiRequest<RestoreInput, ReplicationRestoreResult, ReplicationRestoreResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('replicationRestore'),
        outcome: outcomeWords(ctx.input.deps.t, 'backupRestore'),
        body: ctx.input.point ?? undefined,
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
      },
      onError: (ctx, err) => {
        if (err.code === 'NOT_FOUND') toastFailure(ctx.input.deps, ctx.input.deps.t('replication.restoreNotFound'), err)
        else
          toastFailure(
            ctx.input.deps,
            answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('replication.restoreFailed')),
            err,
          )
        ctx.fail(err.message || 'replication.restoreFailed')
      },
    }),
    dataReload<RestoreInput, ReplicationRestoreResult>(),
  ],
  always: [opsBusy<RestoreInput, ReplicationRestoreResult>(false)],
})

export const migrationsDryRun = defineAction<MigrationsDryRunInput, MigrationsDryRunResult>({
  name: 'migrationsDryRun',
  exclusive: true,
  steps: [
    opsBusy<MigrationsDryRunInput, MigrationsDryRunResult>(true),
    apiRequest<MigrationsDryRunInput, MigrationsDryRunResult, MigrationsDryRunResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('applyMigrations'),
        outcome: null,
        body: { dry: true },
        changesNothing: true,
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
      },
      onError: (ctx, err) => {
        toastFailure(
          ctx.input.deps,
          answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('migrations.dryRunFailed')),
          err,
        )
        ctx.fail(err.message || 'migrations.dryRunFailed')
      },
    }),
  ],
  always: [opsBusy<MigrationsDryRunInput, MigrationsDryRunResult>(false)],
})

export const migrationsApply = defineAction<MigrationsApplyInput, MigrationsApplyResult>({
  name: 'migrationsApply',
  exclusive: true,
  steps: [
    dialogConfirm<MigrationsApplyInput, MigrationsApplyResult>((ctx) => ctx.input.confirmed),
    opsBusy<MigrationsApplyInput, MigrationsApplyResult>(true),
    apiRequest<MigrationsApplyInput, MigrationsApplyResult, MigrationsApplyResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('applyMigrations'),
        outcome: outcomeWords(ctx.input.deps.t, 'migrations'),
        body: { dry: false },
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t(`migrations.applyDone_${pluralRule(ctx.input.deps.lang?.(), value.applied.length)}`, {
            count: value.applied.length,
          }),
        )
      },
      onError: (ctx, err) => {
        toastFailure(
          ctx.input.deps,
          answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('migrations.applyFailed')),
          err,
        )
        ctx.fail(err.message || 'migrations.applyFailed')
      },
    }),
    dataReload<MigrationsApplyInput, MigrationsApplyResult>(),
  ],
  always: [opsBusy<MigrationsApplyInput, MigrationsApplyResult>(false)],
})

interface SentUsername extends WithDeps, CorrectedUsername {
  username: string
  initial?: UserSnapshot
}

function sentUsername({ username, initial, corrected, deps }: SentUsername): { name: string; corrected?: string } {
  if (username === initial?.username) return { name: username }
  const name = correctName(username)
  const said = corrected ?? correctionText(deps.t, deps.lang?.(), name)
  return { name: name.value, ...(said === null ? {} : { corrected: said }) }
}

const ACCOUNT_DONE = {
  created: { plain: 'users.created', named: 'users.createdNamed' },
  saved: { plain: 'users.saved', named: 'users.savedNamed' },
} as const

function toastAccount(input: SentUsername, done: keyof typeof ACCOUNT_DONE): void {
  const { t, toast } = input.deps
  const { name, corrected } = sentUsername(input)
  if (corrected === undefined) toast.success(t(ACCOUNT_DONE[done].plain))
  else toast.success(withNote(t(ACCOUNT_DONE[done].named, { name: saidName(name) }), corrected), FAILURE_TOAST_MS)
}

function checkUsername(ctx: ActionContext<SentUsername & UsernameFieldPort & { ops: BusyPort }, undefined>): void {
  const {
    username,
    initial,
    deps: { t },
  } = ctx.input
  if (username === initial?.username) return
  const { name } = sentUsername(ctx.input)
  const refused =
    name === ''
      ? { key: 'users.usernameRequired', message: t('users.usernameRequired') }
      : isTooLong('username', name, initial?.username)
        ? { key: 'tooLong.username', message: tooLongText(t, 'username').message }
        : null
  if (refused === null) return
  showUsernameError(ctx.input, refused.message)
  ctx.fail(refused.key)
}

const userCreateValidate: ActionStep<UserCreateInput, undefined> = defineUiStep('user.validate', (ctx) => {
  const { password, passwordConfirm, minPasswordLength = DEFAULT_MIN_PASSWORD_LENGTH, ops, deps } = ctx.input
  checkUsername(ctx)
  if (password.length < minPasswordLength) {
    ops.setError?.(deps.t('users.passwordTooShort', { n: minPasswordLength }))
    ctx.fail('users.passwordTooShort')
  }
  if (password !== passwordConfirm) {
    ops.setError?.(deps.t('password.mismatch'))
    ctx.fail('password.mismatch')
  }
})

export const userCreate = defineAction<UserCreateInput, undefined>({
  name: 'userCreate',
  steps: [
    userCreateValidate,
    opsBusy<UserCreateInput, undefined>(true),
    apiRequest<UserCreateInput, undefined, unknown>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('createUser'),
        outcome: outcomeWords(ctx.input.deps.t, 'userCreate'),
        body: {
          username: sentUsername(ctx.input).name,
          password: ctx.input.password,
          ...(ctx.input.roles === undefined ? {} : { roles: ctx.input.roles }),
        },
      }),
      corrects: accountFields,
      onSuccess: (ctx) => {
        toastAccount(ctx.input, 'created')
      },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        if (isNameTaken(err)) {
          showUsernameError(ctx.input, t('users.nameTaken'))
          ctx.fail('users.nameTaken')
        }
        const message =
          unknownRolesMessage(t, err, ctx.input.deps.lang?.()) ?? answeredMessage(t, err, t('users.createFailed'))
        ctx.input.ops.setError?.(failureDisplay(t, message, err), refusalTone(err, message))
        ctx.fail(err.message || 'users.createFailed')
      },
    }),
    dataReload<UserCreateInput, undefined>(),
  ],
  always: [opsBusy<UserCreateInput, undefined>(false)],
})

export const userToggle = defineAction<UserToggleInput, undefined>({
  name: 'userToggle',
  steps: [
    opsBusy<UserToggleInput, undefined>(true),
    apiRequest<UserToggleInput, undefined, unknown>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route(ctx.input.active ? 'deactivateUser' : 'activateUser', {
          id: ctx.input.userId,
        }),
        outcome: outcomeWords(ctx.input.deps.t, ctx.input.active ? 'userDeactivate' : 'userActivate'),
      }),
      onSuccess: () => {},
      onError: (ctx, err) => {
        const message = userErrorMessage(
          ctx.input.deps.t,
          ctx.input.active ? 'deactivate' : 'activate',
          err,
          ctx.input.deps.lang?.(),
        )
        toastFailure(ctx.input.deps, message, err)
        ctx.fail(messageOf(message))
      },
    }),
    dataReload<UserToggleInput, undefined>(),
  ],
  always: [opsBusy<UserToggleInput, undefined>(false)],
})

const refusalTone = (trace: FailureTrace, text: DisplayText): 'warning' | undefined =>
  isAnsweredRefusal(trace) && !isUnworded(text) ? 'warning' : undefined

function showUsernameError(input: UsernameFieldPort & { ops: BusyPort }, message: string): void {
  if (input.fieldError) input.fieldError('username', message)
  else input.ops.setError?.(message)
}

async function callUser<I extends WithDeps & UsernameFieldPort & { ops: BusyPort }>(
  ctx: ActionContext<I, undefined>,
  operation: UserOperation,
  call: ApiCall,
): Promise<void> {
  try {
    const answer = await ctx.input.deps.api(call.route, { ...(call.body === undefined ? {} : { body: call.body }) })
    sayCorrections(ctx.input.deps, [{ answer }], accountFields(ctx.input.deps.t))
  } catch (e) {
    const err = toApiError(e)
    const message = userErrorMessage(ctx.input.deps.t, operation, err, ctx.input.deps.lang?.())
    if (operation === 'update' && isNameTaken(err)) showUsernameError(ctx.input, messageOf(message))
    else
      ctx.input.ops.setError?.(
        failureDisplay(ctx.input.deps.t, message, { ...err, ...(call.outcome ? { outcome: call.outcome } : {}) }),
        refusalTone(err, message),
      )
    ctx.fail(messageOf(message))
  }
}

function rolesChanged(a: readonly string[], b: readonly string[]): boolean {
  return a.length !== b.length || a.some((role, index) => role !== b[index])
}

const userUpdateValidate: ActionStep<UserUpdateInput, undefined> = defineUiStep('user.validate', (ctx) => {
  const { password, passwordConfirm, minPasswordLength = DEFAULT_MIN_PASSWORD_LENGTH, ops, deps } = ctx.input
  checkUsername(ctx)
  if (password.length > 0 && password.length < minPasswordLength) {
    ops.setError?.(deps.t('users.passwordTooShort', { n: minPasswordLength }))
    ctx.fail('users.passwordTooShort')
  }
  if (password !== passwordConfirm) {
    ops.setError?.(deps.t('password.mismatch'))
    ctx.fail('password.mismatch')
  }
})

const userUpdatePatch: ActionStep<UserUpdateInput, undefined> = defineUiStep('user.patch', async (ctx) => {
  const { userId, roles, initial, deps } = ctx.input
  const { name } = sentUsername(ctx.input)
  const renamed = name !== initial.username
  const rerolled = rolesChanged(roles, initial.roles)
  if (!renamed && !rerolled) return
  const body = { ...(renamed ? { username: name } : {}), ...(rerolled ? { roles: [...roles] } : {}) }
  await callUser(ctx, 'update', {
    route: deps.capabilities.route('updateUser', { id: userId }),
    outcome: outcomeWords(deps.t, 'userUpdate'),
    body,
  })
})

const userUpdateActive: ActionStep<UserUpdateInput, undefined> = defineUiStep('user.active', async (ctx) => {
  const { userId, active, initial, deps } = ctx.input
  if (active === initial.active) return
  await callUser(ctx, active ? 'activate' : 'deactivate', {
    route: deps.capabilities.route(active ? 'activateUser' : 'deactivateUser', { id: userId }),
    outcome: outcomeWords(deps.t, active ? 'userActivate' : 'userDeactivate'),
  })
})

const userUpdatePassword: ActionStep<UserUpdateInput, undefined> = defineUiStep('user.password', async (ctx) => {
  const { userId, password, deps } = ctx.input
  if (password.length === 0) return
  await callUser(ctx, 'password', {
    route: deps.capabilities.route('setPassword', { id: userId }),
    outcome: outcomeWords(deps.t, 'userPassword'),
    body: { password },
  })
})

export const userUpdate = defineAction<UserUpdateInput, undefined>({
  name: 'userUpdate',
  steps: [
    userUpdateValidate,
    opsBusy<UserUpdateInput, undefined>(true),
    userUpdatePatch,
    userUpdateActive,
    userUpdatePassword,
    defineUiStep<UserUpdateInput, undefined>('toast.success', (ctx) => {
      toastAccount(ctx.input, 'saved')
    }),
    dataReload<UserUpdateInput, undefined>(),
  ],
  always: [opsBusy<UserUpdateInput, undefined>(false)],
})

const userDeleteRequest: ActionStep<UserDeleteInput, UserDeleteOutcome> = defineUiStep('user.delete', async (ctx) => {
  const { deps, userId, reassignTo, ops } = ctx.input
  try {
    const value = await deps.api<UserDeleteResponse>(deps.capabilities.route('deleteUser', { id: userId }), {
      body: { reassignTo },
    })
    ctx.result = { reassignTo: value.reassignTo, events: value._events ?? null }
  } catch (e) {
    const err = toApiError(e)
    const message = userErrorMessage(deps.t, reassignTo === null ? 'delete' : 'reassign', err, deps.lang?.())
    ops.setError?.(
      failureDisplay(deps.t, message, { ...err, outcome: outcomeWords(deps.t, 'userDelete') }),
      refusalTone(err, message),
    )
    ctx.fail(messageOf(message))
  }
})

const userDeleteToast: ActionStep<UserDeleteInput, UserDeleteOutcome> = defineUiStep('toast.summary', (ctx) => {
  const { t, toast } = ctx.input.deps
  const target = ctx.result?.reassignTo ?? null
  const events = ctx.result?.events ?? null
  if (events?.status === 'error') {
    const pipelines = events.pipelines
      .filter((p) => p.status === 'error')
      .map((p) => p.pipeline)
      .join(', ')
    toast.error(
      t('users.deletedFollowUpFailed', { pipelines }) + t('users.followUpSeeEvents', { tab: t('system.tabs.events') }),
      FAILURE_TOAST_MS,
    )
    return
  }
  const running = events?.pipelines.some((p) => p.status === 'queued' || p.status === 'pending') ?? false
  if (target === null) toast.success(t(running ? 'users.deletedAnonymizedQueued' : 'users.deletedAnonymized'))
  else
    toast.success(t(running ? 'users.deletedReassignedQueued' : 'users.deletedReassigned', { username: target.name }))
})

export const userDelete = defineAction<UserDeleteInput, UserDeleteOutcome>({
  name: 'userDelete',
  steps: [
    dialogConfirm<UserDeleteInput, UserDeleteOutcome>((ctx) => ctx.input.confirmed),
    opsBusy<UserDeleteInput, UserDeleteOutcome>(true),
    userDeleteRequest,
    userDeleteToast,
    dataReload<UserDeleteInput, UserDeleteOutcome>(),
  ],
  always: [opsBusy<UserDeleteInput, UserDeleteOutcome>(false)],
})

export const referencesRebuild = defineAction<ReferencesRebuildInput, RebuildReport>({
  name: 'referencesRebuild',
  exclusive: true,
  steps: [
    opsBusy<ReferencesRebuildInput, RebuildReport>(true),
    apiRequest<ReferencesRebuildInput, RebuildReport, RebuildReport>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('rebuildReferences'),
        outcome: outcomeWords(ctx.input.deps.t, 'refsRebuild'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t('refs.rebuildDone', { documents: value.documents, entries: value.entries }),
        )
      },
      onError: (ctx, err) => {
        toastFailure(
          ctx.input.deps,
          answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('refs.rebuildFailed')),
          err,
        )
        ctx.fail(err.message)
      },
    }),
    dataReload<ReferencesRebuildInput, RebuildReport>(),
  ],
  always: [opsBusy<ReferencesRebuildInput, RebuildReport>(false)],
})

export const linksRebuild = defineAction<LinksRebuildInput, RebuildReport>({
  name: 'linksRebuild',
  exclusive: true,
  steps: [
    opsBusy<LinksRebuildInput, RebuildReport>(true),
    apiRequest<LinksRebuildInput, RebuildReport, RebuildReport>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('rebuildLinks'),
        outcome: outcomeWords(ctx.input.deps.t, 'linksRebuild'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t('references.links.rebuildDone', { documents: value.documents, entries: value.entries }),
        )
      },
      onError: (ctx, err) => {
        toastFailure(
          ctx.input.deps,
          answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('references.links.rebuildFailed')),
          err,
        )
        ctx.fail(err.message)
      },
    }),
    dataReload<LinksRebuildInput, RebuildReport>(),
  ],
  always: [opsBusy<LinksRebuildInput, RebuildReport>(false)],
})

export const previewPrune = defineAction<PreviewPruneInput, PrunePreview>({
  name: 'previewPrune',
  steps: [
    apiRequest<PreviewPruneInput, PrunePreview, ImagesStatus>('api.request', {
      call: (ctx) => ({ route: ctx.input.deps.capabilities.route('imagesStatus'), outcome: null }),
      onSuccess: (ctx, value) => {
        ctx.result = { sizes: [...value.orphaned.sizes], variants: value.orphaned.variants }
      },
      onError: (ctx, err) => {
        toastFailure(ctx.input.deps, answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('images.loadError')), err)
        ctx.fail(err.message || 'images.loadError')
      },
    }),
    guardSelection<PreviewPruneInput, PrunePreview>((ctx) => ctx.result?.sizes ?? []),
  ],
})

export const prune = defineAction<ImagesPruneInput, ImagesPruneResult>({
  name: 'prune',
  exclusive: true,
  steps: [
    dialogConfirm<ImagesPruneInput, ImagesPruneResult>((ctx) => ctx.input.confirmed && ctx.input.sizes.length > 0),
    opsBusy<ImagesPruneInput, ImagesPruneResult>(true),
    apiRequest<ImagesPruneInput, ImagesPruneResult, ImagesPruneResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('pruneImages'),
        outcome: outcomeWords(ctx.input.deps.t, 'imagesPrune'),
        body: { sizes: [...ctx.input.sizes] },
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(ctx.input.deps.t('images.pruneDone'))
      },
      onError: (ctx, err) => {
        const message = answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('images.pruneFailed'))
        ctx.input.ops.setError?.(failureDisplay(ctx.input.deps.t, message, err))
        ctx.fail(messageOf(message))
      },
    }),
    dataReload<ImagesPruneInput, ImagesPruneResult>(),
  ],
  always: [opsBusy<ImagesPruneInput, ImagesPruneResult>(false)],
})

export const imagesRetryFailed = defineAction<ImagesRetryFailedInput, ImagesRetryFailedResult>({
  name: 'imagesRetryFailed',
  exclusive: true,
  steps: [
    dialogConfirm<ImagesRetryFailedInput, ImagesRetryFailedResult>(
      (ctx) => ctx.input.confirmed && ctx.input.variants > 0,
    ),
    opsBusy<ImagesRetryFailedInput, ImagesRetryFailedResult>(true),
    apiRequest<ImagesRetryFailedInput, ImagesRetryFailedResult, ImagesRetryFailedResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('retryFailedImages'),
        outcome: outcomeWords(ctx.input.deps.t, 'imagesRetry'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t('images.retryFailedQueued', {
            variants: ctx.input.deps.t(`images.variantCount_${pluralRule(ctx.input.deps.lang?.(), value.variants)}`, {
              n: value.variants,
            }),
            media: ctx.input.deps.t(`images.mediaCount_${pluralRule(ctx.input.deps.lang?.(), value.media)}`, {
              n: value.media,
            }),
          }),
        )
      },
      onError: (ctx, err) => {
        const message = answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('images.retryFailedError'))
        ctx.input.ops.setError?.(failureDisplay(ctx.input.deps.t, message, err))
        toastFailure(ctx.input.deps, message, err)
        ctx.fail(messageOf(message))
      },
    }),
    dataReload<ImagesRetryFailedInput, ImagesRetryFailedResult>(),
  ],
  always: [opsBusy<ImagesRetryFailedInput, ImagesRetryFailedResult>(false)],
})

export const mediaReconcile = defineAction<MediaReconcileInput, MediaReconcileReport>({
  name: 'mediaReconcile',
  exclusive: true,
  steps: [
    opsBusy<MediaReconcileInput, MediaReconcileReport>(true),
    apiRequest<MediaReconcileInput, MediaReconcileReport, MediaReconcileReport>('api.request', {
      call: (ctx) => ({ route: ctx.input.deps.capabilities.route('reconcileMediaReport'), outcome: null }),
      onSuccess: (ctx, value) => {
        ctx.result = value
      },
      onError: (ctx, err) => {
        const message = answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('media.reconcile.failed'))
        ctx.input.ops.setError?.(failureDisplay(ctx.input.deps.t, message, err))
        toastFailure(ctx.input.deps, message, err)
        ctx.fail(messageOf(message))
      },
    }),
  ],
  always: [opsBusy<MediaReconcileInput, MediaReconcileReport>(false)],
})

function leftText(t: Translate, refused: number, untried: number | undefined): string {
  const count = refused + (untried ?? 0)
  const form = count === 1 ? 'one' : 'other'
  return t(untried === undefined ? `media.reconcile.keysRefused_${form}` : `media.reconcile.keysLeft_${form}`, {
    count,
  })
}

export const mediaReconcileDelete = defineAction<MediaReconcileDeleteInput, MediaReconcileReport>({
  name: 'mediaReconcileDelete',
  exclusive: true,
  steps: [
    dialogConfirm<MediaReconcileDeleteInput, MediaReconcileReport>(
      (ctx) => ctx.input.confirmed && ctx.input.orphans > 0,
    ),
    opsBusy<MediaReconcileDeleteInput, MediaReconcileReport>(true),
    apiRequest<MediaReconcileDeleteInput, MediaReconcileReport, MediaReconcileReport>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('reconcileMediaDelete'),
        outcome: outcomeWords(ctx.input.deps.t, 'reconcileDelete'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(
          ctx.input.deps.t(
            value.blobsWithoutRow.length === 1 ? 'media.reconcile.deleteDone_one' : 'media.reconcile.deleteDone_other',
            { count: value.blobsWithoutRow.length },
          ),
        )
      },
      onError: (ctx, err) => {
        const refused = err.details?.keys?.length ?? 0
        const untried = err.details?.untried
        const lead = answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('media.reconcile.failed'))
        const message =
          refused === 0 ? lead : withMessage(lead, (said) => `${said} ${leftText(ctx.input.deps.t, refused, untried)}`)
        const reasonFix = reasonText(ctx.input.deps.t, { step: err.step ?? 'media', details: err.details })?.fix
        const fix = refused === 0 ? undefined : (reasonFix ?? ctx.input.deps.t('media.reconcile.keys.fix'))
        ctx.input.ops.setError?.(withFix(failureDisplay(ctx.input.deps.t, message, err), fix))
        toastFailure(ctx.input.deps, message, err, undefined, fix)
        ctx.fail(messageOf(message))
      },
    }),
  ],
  always: [opsBusy<MediaReconcileDeleteInput, MediaReconcileReport>(false)],
})

export const repairPublicMedia = defineAction<RepairPublicMediaInput, MediaRepairPublicReport>({
  name: 'repairPublicMedia',
  exclusive: true,
  steps: [
    opsBusy<RepairPublicMediaInput, MediaRepairPublicReport>(true),
    apiRequest<RepairPublicMediaInput, MediaRepairPublicReport, MediaRepairPublicReport>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('repairPublicMedia'),
        outcome: outcomeWords(ctx.input.deps.t, 'publicRepair'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        const written = value._publicMedia.written + value._publicVariants.written
        const removed = value._publicMedia.removed + value._publicVariants.removed
        const missing = value._publicMedia.missing + value._publicVariants.missing
        ctx.input.deps.toast.success(ctx.input.deps.t('delivery.repairPublicDone', { written, removed, missing }))
      },
      onError: (ctx, err) => {
        toastFailure(
          ctx.input.deps,
          answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('delivery.repairPublicFailed')),
          err,
        )
        ctx.fail(err.message || 'delivery.repairPublicFailed')
      },
    }),
  ],
  always: [opsBusy<RepairPublicMediaInput, MediaRepairPublicReport>(false)],
})

const registerSizes: ActionStep<ImagesRegisterInput, ImagesJob> = defineUiStep('api.request:register', async (ctx) => {
  if (ctx.input.sizes.length === 0) return
  try {
    await ctx.input.deps.api(ctx.input.deps.capabilities.route('registerImageSizes'), {
      body: { sizes: [...ctx.input.sizes] },
    })
  } catch (e) {
    if (apiErrorCode(e) === 'CONFLICT') return
    const err = toApiError(e)
    toastFailure(ctx.input.deps, answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('images.registerFailed')), {
      ...err,
      outcome: outcomeWords(ctx.input.deps.t, 'imagesRegister'),
    })
    ctx.fail(err.message || 'images.registerFailed')
  }
})

const syncAfterRegister: ActionStep<ImagesRegisterInput, ImagesJob> = apiRequest<
  ImagesRegisterInput,
  ImagesJob,
  ImagesJob
>('api.request:sync', {
  call: (ctx) => ({
    route: ctx.input.deps.capabilities.route('syncImages'),
    outcome: outcomeWords(ctx.input.deps.t, 'imagesSync'),
  }),
  onSuccess: (ctx, value) => {
    ctx.result = value
    ctx.input.deps.toast.success(ctx.input.deps.t('images.syncStarted'))
  },
  onError: (ctx, err) => {
    if (err.code === 'CONFLICT') return
    toastFailure(ctx.input.deps, answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('images.jobFailed')), err)
    ctx.fail(err.message || 'images.jobFailed')
  },
})

export const imagesRegisterAndSync = defineAction<ImagesRegisterInput, ImagesJob>({
  name: 'imagesRegisterAndSync',
  exclusive: true,
  steps: [
    opsBusy<ImagesRegisterInput, ImagesJob>(true),
    registerSizes,
    syncAfterRegister,
    dataReload<ImagesRegisterInput, ImagesJob>(),
  ],
  always: [opsBusy<ImagesRegisterInput, ImagesJob>(false)],
})

export const eventsRetryAll = defineAction<EventsRetryAllInput, EventsRetryAllResult>({
  name: 'eventsRetryAll',
  exclusive: true,
  steps: [
    dialogConfirm<EventsRetryAllInput, EventsRetryAllResult>((ctx) => ctx.input.count > 0),
    opsBusy<EventsRetryAllInput, EventsRetryAllResult>(true),
    apiRequest<EventsRetryAllInput, EventsRetryAllResult, EventsRetryAllResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('eventsRetryDead'),
        outcome: outcomeWords(ctx.input.deps.t, 'eventsRetryAll'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        const { deps, notice } = ctx.input
        const { skipped } = value
        if (value.retried > 0 || skipped === 0)
          deps.toast.success(
            deps.t(`events.retriedAll_${pluralRule(deps.lang?.(), value.retried)}`, { count: value.retried }),
          )
        if (skipped > 0)
          notice?.({
            message: deps.t(`events.retrySkipped_${pluralRule(deps.lang?.(), skipped)}`, { count: skipped }),
            fix: deps.t(`events.retrySkipped.fix_${pluralRule(deps.lang?.(), skipped)}`),
          })
      },
      onError: (ctx, err) => {
        const { deps, ops } = ctx.input
        const message = answeredMessage(deps.t, err, deps.t('events.retryFailed'))
        if (ops.setError)
          ops.setError(failureDisplay(deps.t, message, err), isAnsweredRefusal(err) ? 'warning' : undefined)
        else toastFailure(deps, message, err)
        ctx.fail(err.message || 'events.retryFailed')
      },
    }),
    dataReload<EventsRetryAllInput, EventsRetryAllResult>(),
  ],
  always: [opsBusy<EventsRetryAllInput, EventsRetryAllResult>(false)],
})

/** Fails with `meta.gone` when the event is no longer pending or running, which a refresh of the lists clears up. */
export const eventsAbandon = defineAction<EventsAbandonInput, EventsAbandonResult>({
  name: 'eventsAbandon',
  exclusive: true,
  steps: [
    opsBusy<EventsAbandonInput, EventsAbandonResult>(true),
    apiRequest<EventsAbandonInput, EventsAbandonResult, EventsAbandonResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('eventsAbandon', { id: ctx.input.id }),
        outcome: outcomeWords(ctx.input.deps.t, 'eventAbandon'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(ctx.input.deps.t('events.abandoned', { list: ctx.input.deps.t('events.dead') }))
      },
      onError: (ctx, err) => {
        const { deps, ops } = ctx.input
        const gone = err.code === 'NOT_FOUND'
        const message = gone
          ? deps.t('events.abandonGone')
          : answeredMessage(deps.t, err, deps.t('events.abandonFailed'))
        ops.setError?.(failureDisplay(deps.t, message, err), isAnsweredRefusal(err) ? 'warning' : undefined)
        ctx.fail(err.message || 'events.abandonFailed', gone ? { gone: true } : undefined)
      },
    }),
    dataReload<EventsAbandonInput, EventsAbandonResult>(),
  ],
  always: [opsBusy<EventsAbandonInput, EventsAbandonResult>(false)],
})

export const eventsRetryOne = defineAction<EventsRetryOneInput, EventsRetryResult>({
  name: 'eventsRetryOne',
  exclusive: true,
  steps: [
    opsBusy<EventsRetryOneInput, EventsRetryResult>(true),
    apiRequest<EventsRetryOneInput, EventsRetryResult, EventsRetryResult>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.route('eventsRetryOne', { id: ctx.input.id }),
        outcome: outcomeWords(ctx.input.deps.t, 'eventRetry'),
      }),
      onSuccess: (ctx, value) => {
        ctx.result = value
        ctx.input.deps.toast.success(ctx.input.deps.t('events.retriedOne'))
      },
      onError: (ctx, err) => {
        if (err.code === 'NOT_FOUND') toastFailure(ctx.input.deps, ctx.input.deps.t('events.retryNotFound'), err)
        else if (err.code === 'RUN_ALIVE') {
          const alive = {
            message: ctx.input.deps.t('events.retryRunAlive', { event: ctx.input.event }),
            fix: ctx.input.deps.t('events.retryRunAlive.fix'),
          }
          if (ctx.input.notice) ctx.input.notice(alive)
          else toastFailure(ctx.input.deps, alive, err)
        } else
          toastFailure(
            ctx.input.deps,
            answeredMessage(ctx.input.deps.t, err, ctx.input.deps.t('events.retryFailed')),
            err,
          )
        ctx.fail(err.message || 'events.retryFailed')
      },
    }),
    dataReload<EventsRetryOneInput, EventsRetryResult>(),
  ],
  always: [opsBusy<EventsRetryOneInput, EventsRetryResult>(false)],
})
