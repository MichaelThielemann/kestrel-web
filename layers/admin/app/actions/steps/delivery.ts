import type { ActionContext, ActionStep } from '#kestrel-core/app/utils/actions'
import { isOwnDeliveryPipeline } from '#kestrel-core/pipelines/delivery-names'
import type { Document, EventRelayStatus } from '#kestrel-admin/types/api'
import { defineUiStep } from '../define'
import type { EditFormPort, SaveOutcome, Translate, WithDeps } from '../types'
import { saveOutcome } from './form'

type RelayState = EventRelayStatus['status']

const WORST_FIRST: readonly RelayState[] = ['error', 'pending', 'queued', 'done']

/** How the document's own publishing or unpublishing went, folded from `_events`; the other pipelines a save starts (marking the pages that show it) never count. `undefined` when neither ran. */
export function ownDeliveryStatus(events: EventRelayStatus | null | undefined): RelayState | undefined {
  const own = new Set(
    (events?.pipelines ?? []).filter((entry) => isOwnDeliveryPipeline(entry.pipeline)).map((entry) => entry.status),
  )
  return WORST_FIRST.find((status) => own.has(status))
}

export function deliverySnapshot<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('delivery.snapshot', async (ctx) => {
    const { form } = ctx.input
    if (saveOutcome(ctx, 'delivery.snapshot').failed || !form.deliveryEnabled || !form.hasDelivery) return
    await form.snapshotDelivery()
  })
}

/** What following a write needs of the form. */
export type FollowPort = Pick<
  EditFormPort,
  'deliveryEnabled' | 'hasDelivery' | 'workflow' | 'loadDelivery' | 'trackDelivery'
>

/** Whether the written record is in a state that takes its page off the site. */
export function isWithdrawn(workflow: ReturnType<FollowPort['workflow']>, record: Document | null): boolean {
  const state = workflow === undefined || record === null ? undefined : Reflect.get(record, workflow.field)
  return typeof state === 'string' && state !== workflow?.live
}

/** Reads the delivery status after a write of the record and follows the delivery the queue still owes for it. */
export async function followWrite(
  form: FollowPort,
  record: Document | null,
  events: EventRelayStatus | null | undefined,
): Promise<void> {
  if (!form.deliveryEnabled) return
  await form.loadDelivery()
  const own = form.hasDelivery ? ownDeliveryStatus(events) : undefined
  const savedAt = record?.updatedAt
  form.trackDelivery(
    typeof savedAt === 'number' ? savedAt : null,
    own !== undefined && isQueuedDelivery(own),
    isWithdrawn(form.workflow(), record),
    own === 'done',
  )
}

export function deliveryRefresh<I extends { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('delivery.refresh', async (ctx) => {
    const outcome = saveOutcome(ctx, 'delivery.refresh')
    if (outcome.failed) return
    await followWrite(ctx.input.form, outcome.record, outcome.events)
  })
}

/** Whether `status` is a delivery answer only the events queue produces — `events-direct` never reports `pending` or `queued` for its own delivery. */
export function isQueuedDelivery(status: RelayState): boolean {
  return status === 'queued' || status === 'pending'
}

export function retrySuffix(t: Translate, queued: boolean): string {
  return queued
    ? t('editorStatus.delivery.retryQueue', { tab: t('system.tabs.events') })
    : t('editorStatus.delivery.retryDelivery', { tab: t('system.tabs.delivery') })
}

/** The toast for a delivery that failed after the save answered, or whose answer said so. */
export function deliveryFailedText(t: Translate, withdrawn: boolean, canRerender: boolean): string {
  const lead = t(withdrawn ? 'editorStatus.delivery.withdrawFailed' : 'editorStatus.delivery.failed')
  return canRerender ? `${lead}${retrySuffix(t, false)}` : `${lead} ${t('editorStatus.delivery.askAdmin')}`
}

/** What a person can do about a delivery that failed for good: re-render it, or tell an administrator. */
export function nextStepText(t: Translate, canRerender: boolean): string {
  return canRerender ? retrySuffix(t, false).trim() : t('editorStatus.delivery.askAdmin')
}

/** What the editor says once a delivery took longer than it follows it. */
export function overdueText(t: Translate, seesEvents: boolean): string {
  return seesEvents
    ? t('editorStatus.delivery.overdue', { tab: t('system.tabs.events') })
    : t('editorStatus.delivery.overdueAdmin')
}

/** How long a toast that names a place to retry stays, long enough to read it and open that place. */
export const RETRY_TOAST_MS = 10_000
const PENDING_TOAST_MS = 6000

/** Whether the save's own delivery is still owed by the queue: the success toast then makes way for the one that says so. */
export function deliveryOwed<I extends { form: EditFormPort }>(ctx: ActionContext<I, SaveOutcome>): boolean {
  const outcome = ctx.result
  if (outcome === undefined || outcome.failed || !ctx.input.form.hasDelivery) return false
  const status = ownDeliveryStatus(outcome.events)
  return status !== undefined && isQueuedDelivery(status)
}

export function deliveryToast<I extends WithDeps & { form: EditFormPort }>(): ActionStep<I, SaveOutcome> {
  return defineUiStep<I, SaveOutcome>('delivery.toast', (ctx) => {
    const outcome = saveOutcome(ctx, 'delivery.toast')
    if (outcome.failed || !ctx.input.form.hasDelivery) return
    const status = ownDeliveryStatus(outcome.events)
    if (status === undefined || status === 'done') return
    const { t, toast } = ctx.input.deps
    const withdrawn = isWithdrawn(ctx.input.form.workflow(), outcome.record) && ctx.input.form.wasOnline()
    if (status === 'error')
      toast.error(deliveryFailedText(t, withdrawn, ctx.input.deps.capabilities.has('publishAllPages')), RETRY_TOAST_MS)
    else if (!ctx.input.form.uploadsLeft?.().length)
      ctx.input.form.noteDeliveryToast(toast.info(t('editorStatus.delivery.pending'), PENDING_TOAST_MS))
  })
}
