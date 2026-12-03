import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { ActionContext, ActionResult, ActionStep } from '#kestrel-core/app/utils/actions'
import { answeredMessage, failureText, retryableMessage, type FailureTrace } from '../../composables/useApi'
import { defineUiStep } from '../define'
import type { ActionDeps, BusyPort, EachItemResult, EachReport, ToastPort, Translate, WithDeps } from '../types'

export interface ToastErrorPick {
  key?: string
  message?: string
  params?: Record<string, unknown>
  status?: number
  runId?: string
  requestId?: string
  reached?: boolean
  retryable?: boolean
  details?: ApiErrorDetails
  note?: string
}

/** The timeout of an error toast that names an error id: 0, so that it stays until it is dismissed and the id can be copied. */
export const FAILURE_TOAST_MS = 0

/** Toasts `text`, which already names its request; a toast that shows the error id stays until it is dismissed. */
export function toastFailureText(deps: { toast: Pick<ToastPort, 'error'> }, text: string, trace: FailureTrace): void {
  const id = trace.requestId ?? trace.runId
  if (id && text.includes(id)) deps.toast.error(text, FAILURE_TOAST_MS)
  else deps.toast.error(text)
}

/**
 * The last failure of `report` as `leadKey`, translated with the item's `id`, followed by the message of its answer
 * and the HTTP status and the error id of its request, see `answeredMessage` and `failureText`; null when it has none.
 */
export function lastFailureText(t: Translate, report: EachReport<unknown>, leadKey: string, names?: ItemNames): string | null {
  const last = [...report.results].reverse().find((item) => !item.ok)
  if (!last) return null
  return failureText(t, answeredMessage(t, last, itemLead(t, leadKey, last.id, names)), last)
}

/** The name an item is shown under, or undefined when it has none. */
export type ItemNames = (id: string) => string | undefined

/**
 * `leadKey` translated with the item's name as `id`. With `names`, an item without a name reads as the unnamed variant of the lead
 * instead of showing its id; without `names` the item's own `id` is the name.
 */
export function itemLead(t: Translate, leadKey: string, id: string, names?: ItemNames): string {
  if (!names) return t(leadKey, { id })
  const name = names(id)
  if (name) return t(leadKey, { id: name })
  return t(UNNAMED_LEADS[leadKey] ?? leadKey, { id: '' })
}

const UNNAMED_LEADS: Readonly<Record<string, string>> = { 'editor.deleteFailed': 'editor.deleteFailedUnnamed' }

/** Toasts the failure of `item` as `leadKey`, translated with the item's `id`, see `lastFailureText`. */
export function toastItemFailure(deps: { t: Translate, toast: Pick<ToastPort, 'error'> }, item: EachItemResult<unknown>, leadKey: string, names?: ItemNames): void {
  toastFailure(deps, answeredMessage(deps.t, item, itemLead(deps.t, leadKey, item.id, names)), item)
}

/**
 * Toasts the last failed item of the report that `skip` does not exclude, for a run that partly succeeded; a run
 * where nothing succeeded reports through the inline error instead.
 */
export function toastPartialFailure<I extends WithDeps>(leadKey: string, names: (input: I) => ItemNames | undefined, skip?: (item: EachItemResult<unknown>) => boolean): ActionStep<I, EachReport<unknown>> {
  return defineUiStep<I, EachReport<unknown>>('toast.partialFailure', (ctx) => {
    const report = ctx.result
    if (!report || report.failed === 0) return
    const last = [...report.results].reverse().find((item) => !item.ok && !skip?.(item))
    if (last) toastItemFailure(ctx.input.deps, last, leadKey, names(ctx.input))
  })
}

/** `text` followed by `note` as a sentence of its own. */
export function withNote(text: string, note: string | undefined): string {
  if (!note) return text
  return `${text}${/[.!?]$/.test(text) ? ' ' : '. '}${note}`
}

/** Toasts `message` with the HTTP status and the error id of the failed request, see `failureText`, and `note` after them. */
export function toastFailure(deps: { t: Translate, toast: Pick<ToastPort, 'error'> }, message: string, trace: FailureTrace, note?: string): void {
  toastFailureText(deps, withNote(failureText(deps.t, message, trace), note), trace)
}

export function toastSuccess<I extends WithDeps, R = unknown>(pick: (ctx: ActionContext<I, R>) => { key: string, params?: Record<string, unknown>, tone?: 'info' } | null): ActionStep<I, R> {
  return defineUiStep<I, R>('toast.success', (ctx) => {
    const message = pick(ctx)
    if (!message) return
    const { t, toast } = ctx.input.deps
    if (message.tone === 'info') toast.info(t(message.key, message.params))
    else toast.success(t(message.key, message.params))
  })
}

export function toastError<I extends WithDeps, R = unknown>(pick: (ctx: ActionContext<I, R>) => ToastErrorPick | null): ActionStep<I, R> {
  return defineUiStep<I, R>('toast.error', (ctx) => {
    const picked = pick(ctx)
    if (!picked) return
    const { t } = ctx.input.deps
    const text = picked.retryable ? retryableMessage(t, picked.details) : picked.message || (picked.key ? t(picked.key, picked.params) : '')
    if (!text) return
    toastFailure(ctx.input.deps, text, picked, picked.note)
  })
}

export function toastSummary<I extends WithDeps, R = unknown>(pick: (ctx: ActionContext<I, R>) => { report: EachReport<unknown>, successKey: string, params?: Record<string, unknown> }): ActionStep<I, R> {
  return defineUiStep<I, R>('toast.summary', (ctx) => {
    const { report, successKey, params } = pick(ctx)
    if (report.failed > 0) return
    const { t, toast } = ctx.input.deps
    toast.success(t(successKey, params))
  })
}

export function opsBusy<I extends { ops: BusyPort }, R = unknown>(on: boolean): ActionStep<I, R> {
  return defineUiStep<I, R>(`ops.busy:${on ? 'on' : 'off'}`, (ctx) => {
    if (on) {
      ctx.input.ops.setBusy(true)
      ctx.input.ops.setError?.(null)
      ctx.input.ops.setSessionExpired?.(false)
      return
    }
    if (ctx.input.ops.busy()) ctx.input.ops.setBusy(false)
  })
}

export function opsError<I extends { ops: BusyPort }, R = unknown>(pick: (ctx: ActionContext<I, R>) => string | null): ActionStep<I, R> {
  return defineUiStep<I, R>('ops.error', (ctx) => {
    const message = pick(ctx)
    if (message === null) return
    ctx.input.ops.setError?.(message)
  })
}

export function toastUnexpected<R>(deps: ActionDeps, result: ActionResult<R>): void {
  if (!result.ok && result.meta?.unexpected === true) deps.toast.error(deps.t('toast.unexpected'))
}
