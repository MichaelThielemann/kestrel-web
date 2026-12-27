import type { ApiErrorDetails, EventRelayStatus, ReferenceTo, TranslationState } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { DeleteConsent } from '../utils/delete-consent'
import { defineAction, type ActionStep } from '#kestrel-core/app/utils/actions'
import { answeredMessage, failureDisplay, isOutcomeUnknown, outcomeWords } from '../utils/api-failure'
import { stackTexts } from '../utils/display-text'
import { deleteLead, isReferenced, previewDeleteAction, deleteOutcome } from './shared'
import { isTranslationRefusalReason, translationRefusalTexts } from '../utils/translation-refusals'
import { referrersOf } from '../utils/references'
import { translationSourceValues } from '../utils/translation-copy'
import type { StartPage } from '../utils/edit-form'
import { apiEach, apiRequest, apiWrite } from './steps/api'
import { duplicateCreate, toastDuplicateFailure, type DuplicateOutcome, type DuplicateTarget } from './steps/duplicate'
import { correctedIn, placesOf } from './steps/corrected'
import {
  deliveryOwed,
  deliveryRefresh,
  deliverySnapshot,
  deliveryToast,
  isQueuedDelivery,
  ownDeliveryStatus,
  retrySuffix,
} from './steps/delivery'
import { formRebase } from './steps/rebase'
import {
  correctedForm,
  formCorrected,
  formMapErrors,
  formOutcome,
  formRebaseline,
  formReset,
  formRestoreStatus,
  formRevealError,
  formSaving,
  formSetStatus,
  formValidate,
  goneText,
  saysCorrections,
  sentAs,
  statusFailedLead,
} from './steps/form'
import {
  dialogConfirm,
  guardAnySucceeded,
  guardBypass,
  guardRemoval,
  guardStatus,
  guardTab,
  guardUnsaved,
} from './steps/guard'
import { defineUiStep } from './define'
import {
  FAILURE_TOAST_MS,
  hasReportedFailure,
  isAccountRefusal,
  opsBusy,
  toastFailure,
  toastFailureText,
  toastPartialFailure,
  toastSuccess,
  type ItemNames,
} from './steps/notify'
import { routeNavigate } from './steps/route'
import type {
  BusyPort,
  ConfirmPort,
  EachReport,
  EditFormPort,
  NavigatePort,
  QueryValue,
  RefreshPort,
  SaveOutcome,
  Translate,
  WithDeps,
} from './types'
import { hiddenVersion, isStaleConflict, withExpectedUpdatedAt } from '../utils/save-conflict'
import { duplicateQuestion } from '../utils/questions'

export type { SaveOutcome } from './types'

export interface SaveInput extends WithDeps {
  form: EditFormPort
  /** The save creates again a record deleted while it was edited. */
  recreate?: boolean
  /** The save is the first part of publishing the record. */
  publishing?: boolean
}
export interface SetStatusInput extends SaveInput {
  status: string
  /** The status the form held before; put back when the change was not saved, so the next save does not send it. */
  previousStatus?: string
}

export interface DiscardInput {
  t: Translate
  confirm: ConfirmPort
  navigate: NavigatePort
  to: string
}

export interface LeaveInput {
  navigate: NavigatePort
  bypassGuard: () => void
  to: string
}

export interface DeleteRecordInput extends WithDeps {
  collection: string
  ids: readonly string[]
  confirmed: boolean
  hasDelivery?: boolean
  /** Whether the record has a public page. */
  online?: boolean
  /** The name each record is shown under in a failure message; a record without one reads as a nameless failure. */
  names?: ItemNames
  /** The `updatedAt` of the record as the editor holds it; the delete is refused when the record was stored since. With `null`, which stands for one the account does not see, nothing is sent and it fails as `versionHidden`. */
  expectedUpdatedAt: number | null | undefined
  /** Called when the delete was refused because the record was stored elsewhere since the editor read it. */
  onStale?: RefreshPort
  /** What the delete of a record agrees to break. */
  consentOf?: ((id: string) => DeleteConsent | undefined) | undefined
  /** Called with the id of a record the server refused to delete, the records that refer to it and what the server said about it, in place of an error. */
  onReferenced?: (id: string, refs: ReferenceTo[], details: ApiErrorDetails | undefined) => void
  ops: BusyPort
  navigate: NavigatePort
  bypassGuard: () => void
  to: string
}

export interface DeleteTranslationInput extends WithDeps {
  collection: string
  id: string
  locale: string
  /** The `updatedAt` of the record as the editor holds it; the removal is refused when the record was stored since. With `null`, which stands for one the account does not see, nothing is sent and it fails as `versionHidden`. */
  expectedUpdatedAt: number | null | undefined
  /** Called when the removal was refused because the record was stored elsewhere since the editor read it. */
  onStale?: RefreshPort
  confirmed: boolean
  ops: BusyPort
  navigate: NavigatePort
  bypassGuard: () => void
  to: string
}

export interface MarkTranslationCurrentInput extends WithDeps {
  collection: string
  id: string
  locale: string
  /** The `updatedAt` of the record as the editor holds it; the confirmation is refused when the record was stored since. With `null`, which stands for one the account does not see, nothing is sent and it fails as `versionHidden`. */
  expectedUpdatedAt: number | null | undefined
  ops: BusyPort
  /** Called when the confirmation was refused because the record was stored elsewhere since the editor read it. */
  onStale?: RefreshPort
  onDone: (state: TranslationState) => void
}

export interface CopyTranslationInput extends WithDeps {
  form: EditFormPort
  fields: Record<string, SerializedField>
  startPage: StartPage | undefined
  source: string
  /** Whether `source` is the default language, as it is without this. */
  fromDefault?: boolean
  confirmed: boolean
}

export interface DuplicateRecordInput extends DuplicateTarget {
  id: string
  /** A field grant hides fields of the record from the account, so the copy has none of their values. */
  partial?: boolean
  /** Asked before anything is read when edits of the open record would be left behind. */
  confirm: ConfirmPort
  ops: BusyPort
  navigate: NavigatePort
  bypassGuard: () => void
  to: (copyId: string) => string
  /** Called when the record to copy no longer exists. */
  onGone?: () => void
}

export interface SwitchTabInput {
  t: Translate
  confirm: ConfirmPort
  navigate: NavigatePort
  tabs: readonly string[]
  activeTab: string
  tab: string
  query: Record<string, QueryValue>
}

function saveSteps<I extends SaveInput>(publishing?: (input: I) => boolean): ActionStep<I, SaveOutcome>[] {
  const goesLive = (input: I): boolean => input.publishing === true || publishing?.(input) === true
  return [
    formReset<I>(),
    formValidate<I>(),
    guardRemoval<I>(goesLive),
    formSaving<I, SaveOutcome>(true),
    deliverySnapshot<I>(),
    apiWrite<I>(),
    formRebase<I>(publishing, goesLive),
    deliveryRefresh<I>(),
    deliveryToast<I>(),
    formRebaseline<I>(),
    formCorrected<I>(),
    formMapErrors<I>(),
    formOutcome<I>(),
    defineUiStep<I, SaveOutcome>('toast.uploadsLeft', (ctx) => {
      if (!ctx.result || ctx.result.failed) return
      ctx.input.form.sayUploadsLeft?.({
        published: publishing?.(ctx.input) === true,
        merged: ctx.result.merged === true,
      })
    }),
    toastSuccess<I, SaveOutcome>(
      (ctx) => {
        if (deliveryOwed(ctx) || ctx.input.form.leavingLive?.() === true || ctx.input.form.uploadsLeft?.().length)
          return null
        if (ctx.input.recreate) return { key: 'toast.recreated' }
        if (ctx.result?.merged) return { key: 'toast.savedMerged' }
        return ctx.input.form.statusShown ? null : { key: 'toast.saved' }
      },
      ({ input: { deps, form }, result }) =>
        saysCorrections(form) ? null : correctedForm(deps, form, result?.corrected, result?.sent),
    ),
  ]
}

function saveAlways<I extends SaveInput>(failedLead?: (input: I) => string | undefined): ActionStep<I, SaveOutcome>[] {
  return [
    formSaving<I, SaveOutcome>(false),
    formRevealError<I>(),
    defineUiStep<I, SaveOutcome>('toast.error', (ctx) => {
      if (!ctx.result?.failed || ctx.result.conflict) return
      const { deps, form } = ctx.input
      if (form.sessionExpired()) return
      const failure = ctx.result.failure ?? {}
      if (isStaleConflict(failure) || isAccountRefusal(failure)) return
      const gone = ctx.result.failure ? null : goneText(deps.t, deps.lang?.(), form)
      if (gone !== null) {
        if (deps.toast.warning) deps.toast.warning(gone)
        else deps.toast.error(gone)
        return
      }
      if (form.marksInput()) return
      const lead = failedLead?.(ctx.input)
      if (form.formError()) {
        if (lead !== undefined) return
        const notice = deps.t(isOutcomeUnknown(failure) ? 'editor.noAnswerSeeForm' : 'editor.notSavedSeeForm')
        if (form.formErrorTone?.() === 'warning' && deps.toast.warning) deps.toast.warning(notice)
        else deps.toast.error(notice)
      } else {
        const { status, previousStatus } = ctx.input as Partial<SetStatusInput>
        const sent = ctx.result.failure ? sentAs(deps.t, form, ctx.result.failure, status, previousStatus) : failure
        toastFailureText(deps, failureDisplay(deps.t, lead ?? deps.t('editor.saveFailed'), sent, { save: true }), sent)
      }
    }),
  ]
}

export const saveRecord = defineAction<SaveInput, SaveOutcome>({
  name: 'saveRecord',
  steps: saveSteps<SaveInput>(),
  always: saveAlways<SaveInput>(),
})

export const setStatus = defineAction<SetStatusInput, SaveOutcome>({
  name: 'setStatus',
  steps: [
    guardStatus<SetStatusInput, SaveOutcome>(),
    formSetStatus<SetStatusInput, SaveOutcome>(),
    ...saveSteps<SetStatusInput>((input) => input.status === input.form.workflow()?.live),
  ],
  always: [
    formRestoreStatus<SetStatusInput>(),
    ...saveAlways<SetStatusInput>((input) =>
      statusFailedLead(input.deps.t, input.form, input.status, input.previousStatus),
    ),
  ],
})

export const discardRecord = defineAction<DiscardInput, undefined>({
  name: 'discardRecord',
  steps: [
    guardUnsaved<DiscardInput, undefined>(),
    routeNavigate<DiscardInput, undefined>((ctx) => ({ kind: 'path', to: ctx.input.to })),
  ],
})

export const leaveEditor = defineAction<LeaveInput, undefined>({
  name: 'leaveEditor',
  steps: [
    guardBypass<LeaveInput, undefined>(),
    routeNavigate<LeaveInput, undefined>((ctx) => ({ kind: 'path', to: ctx.input.to })),
  ],
})

export const previewDeleteRecord = previewDeleteAction('previewDeleteRecord')

interface DeleteResponse {
  _events?: EventRelayStatus
}

type DeleteReport = EachReport<DeleteResponse>

function worstDeliveryStatus(report: DeleteReport): EventRelayStatus['status'] | undefined {
  const statuses = report.results
    .filter((item) => item.ok)
    .map((item) => ownDeliveryStatus(item.value?._events))
    .filter((status): status is EventRelayStatus['status'] => status !== undefined)
  if (statuses.includes('error')) return 'error'
  if (statuses.includes('pending')) return 'pending'
  return statuses[0]
}

function deleteDeliveryToast<I extends WithDeps & { hasDelivery?: boolean; online?: boolean }>(): ActionStep<
  I,
  DeleteReport
> {
  return defineUiStep<I, DeleteReport>('delivery.deleteToast', (ctx) => {
    if (!ctx.input.hasDelivery || ctx.result === undefined) return
    const status = worstDeliveryStatus(ctx.result)
    if (status !== 'error') return
    const { t, toast } = ctx.input.deps
    toast.error(
      `${t(ctx.input.online === true ? 'editorStatus.delivery.deleteFailed' : 'editorStatus.delivery.deleteUpdateFailed')}${retrySuffix(t, isQueuedDelivery(status))}`,
      FAILURE_TOAST_MS,
    )
  })
}

export const deleteRecord = defineAction<DeleteRecordInput, DeleteReport>({
  name: 'deleteRecord',
  exclusive: true,
  steps: [
    dialogConfirm<DeleteRecordInput, DeleteReport>((ctx) => ctx.input.confirmed),
    opsBusy<DeleteRecordInput, DeleteReport>(true),
    apiEach<DeleteRecordInput, DeleteReport, DeleteResponse>('api.each', {
      items: (ctx) => ctx.input.ids,
      refuse: (ctx) => hiddenVersion(ctx.input.expectedUpdatedAt),
      call: (ctx, id) => {
        const query = withExpectedUpdatedAt({ ...ctx.input.consentOf?.(id) }, ctx.input.expectedUpdatedAt) ?? {}
        const route = ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'delete', { id })
        const outcome = deleteOutcome(ctx.input.deps.t, ctx.input.names, id)
        return Object.keys(query).length === 0 ? { route, outcome } : { route, outcome, query }
      },
      policy: 'continue',
      onItemError: (ctx, item) => {
        if (isStaleConflict(item)) void ctx.input.onStale?.()
        if (isReferenced(item)) ctx.input.onReferenced?.(item.id, referrersOf(item.details), item.details)
      },
      onDone: (ctx, report) => {
        ctx.result = report
      },
    }),
    deleteDeliveryToast<DeleteRecordInput>(),
    guardAnySucceeded<DeleteRecordInput>(deleteLead),
    toastPartialFailure<DeleteRecordInput>(deleteLead, isReferenced),
    guardBypass<DeleteRecordInput, DeleteReport>(),
    routeNavigate<DeleteRecordInput, DeleteReport>((ctx) => ({ kind: 'path', to: ctx.input.to })),
    toastSuccess<DeleteRecordInput, DeleteReport>((ctx) =>
      hasReportedFailure(ctx.result, isReferenced)
        ? null
        : {
            key: ctx.input.deps.capabilities.hasVerb(ctx.input.collection, 'trash')
              ? 'toast.movedToTrash'
              : 'toast.deleted',
          },
    ),
  ],
  always: [opsBusy<DeleteRecordInput, DeleteReport>(false)],
})

export const deleteTranslation = defineAction<DeleteTranslationInput, undefined>({
  name: 'deleteTranslation',
  steps: [
    dialogConfirm<DeleteTranslationInput, undefined>((ctx) => ctx.input.confirmed),
    opsBusy<DeleteTranslationInput, undefined>(true),
    apiRequest<DeleteTranslationInput, undefined, unknown>('api.request', {
      refuse: (ctx) => hiddenVersion(ctx.input.expectedUpdatedAt),
      call: (ctx) => {
        const query = withExpectedUpdatedAt(undefined, ctx.input.expectedUpdatedAt)
        const route = ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'deleteTranslation', {
          id: ctx.input.id,
          locale: ctx.input.locale,
        })
        const outcome = outcomeWords(ctx.input.deps.t, 'translationDelete')
        return query === undefined ? { route, outcome } : { route, outcome, query }
      },
      onSuccess: () => {},
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        if (isStaleConflict(err)) {
          ctx.input.ops.setError?.(
            { message: t('editor.translationDeleteStale'), fix: t('editor.translationDeleteStale.fix') },
            'warning',
          )
          void ctx.input.onStale?.()
          ctx.fail(err.message)
          return
        }
        const below = err.details?.fields?.find((f) => f.reason === 'publishedBelowLosePath')
        const named = [{ reason: err.details?.reason, locale: undefined }, ...(err.details?.fields ?? [])].flatMap(
          ({ reason, locale }) =>
            reason !== undefined && isTranslationRefusalReason(reason) ? [{ reason, locale: locale ?? '' }] : [],
        )
        if (!below && named.length > 0) {
          const removed = ctx.input.locale
          const refusals = named.map(({ reason, locale }) => ({ reason, step: '', type: ctx.input.collection, locale }))
          ctx.input.ops.setError?.(stackTexts(translationRefusalTexts(t, refusals, removed, () => null)), 'warning')
          ctx.fail(err.message)
          return
        }
        if (below) {
          const locales = new Set((below.affected ?? []).map((a) => a.locale || ctx.input.locale))
          if (locales.size === 0) locales.add(ctx.input.locale)
          ctx.input.ops.setError?.(
            {
              message: t('editor.translationDeleteBelow', {
                locales: [...locales].map((l) => l.toUpperCase()).join(', '),
              }),
              fix: t('editor.translationDeleteBelow.fix'),
            },
            'warning',
          )
          ctx.fail(err.message)
          return
        }
        toastFailure(ctx.input.deps, answeredMessage(t, err, t('editor.translationDeleteFailed')), err)
        ctx.fail(err.message)
      },
    }),
    guardBypass<DeleteTranslationInput, undefined>(),
    routeNavigate<DeleteTranslationInput, undefined>((ctx) => ({ kind: 'path', to: ctx.input.to })),
    toastSuccess<DeleteTranslationInput, undefined>((ctx) => ({
      key: ctx.input.deps.capabilities.hasVerb(ctx.input.collection, 'trash')
        ? 'toast.translationMovedToTrash'
        : 'toast.translationDeleted',
    })),
  ],
  always: [opsBusy<DeleteTranslationInput, undefined>(false)],
})

export const markTranslationCurrent = defineAction<MarkTranslationCurrentInput, undefined>({
  name: 'markTranslationCurrent',
  steps: [
    opsBusy<MarkTranslationCurrentInput, undefined>(true),
    apiRequest<MarkTranslationCurrentInput, undefined, TranslationState>('api.request', {
      refuse: (ctx) => hiddenVersion(ctx.input.expectedUpdatedAt),
      call: (ctx) => {
        const query = withExpectedUpdatedAt(undefined, ctx.input.expectedUpdatedAt)
        const route = ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'markTranslationCurrent', {
          id: ctx.input.id,
          locale: ctx.input.locale,
        })
        const outcome = outcomeWords(ctx.input.deps.t, 'translationCurrent')
        return query === undefined ? { route, outcome } : { route, outcome, query }
      },
      onSuccess: (ctx, state) => ctx.input.onDone(state),
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        if (isStaleConflict(err)) {
          ctx.input.ops.setError?.(t('editor.translationCurrentStale'), 'warning')
          void ctx.input.onStale?.()
          ctx.fail(err.message)
          return
        }
        toastFailure(ctx.input.deps, answeredMessage(t, err, t('editor.translationCurrentFailed')), err)
        ctx.fail(err.message)
      },
    }),
    toastSuccess<MarkTranslationCurrentInput, undefined>(() => ({ key: 'toast.translationCurrent' })),
  ],
  always: [opsBusy<MarkTranslationCurrentInput, undefined>(false)],
})

export const copyTranslation = defineAction<CopyTranslationInput, undefined>({
  name: 'copyTranslation',
  steps: [
    dialogConfirm<CopyTranslationInput, undefined>((ctx) => ctx.input.confirmed),
    apiRequest<CopyTranslationInput, undefined, Record<string, unknown>>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.form.collection, 'readAny', { id: ctx.input.form.id }),
        outcome: null,
        query: { locale: ctx.input.source },
      }),
      onSuccess: (ctx, doc) => {
        const values = translationSourceValues(ctx.input.fields, doc, ctx.input.startPage, ctx.input.fromDefault)
        for (const [name, value] of Object.entries(values)) ctx.input.form.setField(name, value)
      },
      onError: (ctx, err) => {
        const { t } = ctx.input.deps
        toastFailure(
          ctx.input.deps,
          answeredMessage(t, err, t('localeBar.copyFailed', { locale: ctx.input.source.toUpperCase() })),
          err,
        )
        ctx.fail(err.message)
      },
    }),
    toastSuccess<CopyTranslationInput, undefined>((ctx) => ({
      key: 'toast.translationCopied',
      params: { locale: ctx.input.source.toUpperCase() },
    })),
  ],
})

export const switchSystemTab = defineAction<SwitchTabInput, undefined>({
  name: 'switchSystemTab',
  steps: [
    guardTab<SwitchTabInput, undefined>(),
    guardUnsaved<SwitchTabInput, undefined>(),
    routeNavigate<SwitchTabInput, undefined>((ctx) => ({
      kind: 'query',
      query: { ...ctx.input.query, tab: ctx.input.tab },
    })),
  ],
})

export const duplicateRecord = defineAction<DuplicateRecordInput, DuplicateOutcome>({
  name: 'duplicateRecord',
  exclusive: true,
  steps: [
    defineUiStep<DuplicateRecordInput, DuplicateOutcome>('guard.unsaved', async (ctx) => {
      const { deps, confirm } = ctx.input
      if (!(await confirm(duplicateQuestion(deps.t)))) ctx.fail('guard.unsaved')
    }),
    opsBusy<DuplicateRecordInput, DuplicateOutcome>(true),
    apiRequest<DuplicateRecordInput, DuplicateOutcome, Record<string, unknown>>('api.request', {
      call: (ctx) => ({
        route: ctx.input.deps.capabilities.verbRoute(ctx.input.collection, 'readAny', { id: ctx.input.id }),
        outcome: null,
        ...(ctx.input.translatable ? { query: { locale: ctx.input.locale } } : {}),
      }),
      onSuccess: (ctx, source) => {
        ctx.result = { source }
      },
      onError: (ctx, err) => {
        const { deps, fields } = ctx.input
        if (err.code === 'NOT_FOUND' && err.reached !== false) ctx.input.onGone?.()
        ctx.fail(toastDuplicateFailure(deps, err, fields, false))
      },
    }),
    duplicateCreate<DuplicateRecordInput>(),
    guardBypass<DuplicateRecordInput, DuplicateOutcome>(),
    routeNavigate<DuplicateRecordInput, DuplicateOutcome>((ctx) => {
      const copyId = ctx.result?.copy?.id
      return copyId === undefined ? null : { kind: 'path', to: ctx.input.to(copyId) }
    }),
    toastSuccess<DuplicateRecordInput, DuplicateOutcome>(
      (ctx) => {
        const { skipped = [], leftOut = [] } = ctx.result ?? {}
        const partial = ctx.input.partial === true
        const fields = skipped.join(', ')
        return {
          ...(fields === ''
            ? { key: partial ? 'toast.duplicatedPartial' : 'toast.duplicated' }
            : { key: partial ? 'toast.duplicatedPartialWithout' : 'toast.duplicatedWithout', params: { fields } }),
          ...(leftOut.length > 0 ? { listed: { lead: ctx.input.deps.t('duplicate.leftOut'), lines: leftOut } } : {}),
          ...(partial || fields !== '' || leftOut.length > 0 ? { tone: 'info' as const } : {}),
        }
      },
      ({ input: { deps, fields }, result }) =>
        correctedIn(deps, [{ answer: result?.copy }], placesOf(deps, { fields, blocks: [] })),
    ),
  ],
  always: [opsBusy<DuplicateRecordInput, DuplicateOutcome>(false)],
})
