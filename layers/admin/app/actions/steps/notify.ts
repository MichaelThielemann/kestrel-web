import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { ActionContext, ActionResult, ActionStep } from '#kestrel-core/app/utils/actions'
import { answeredMessage, errorIdOf, errorIdPart, failureDisplay, isAnsweredRefusal, retryableMessage, type FailureTrace } from '../../utils/api-failure'
import { shownErrorId, withMessage, type DisplayText } from '../../utils/display-text'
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
  step?: string
  details?: ApiErrorDetails
  note?: string
}

/** The timeout of an error toast that names an error id: 0, so that it stays until it is dismissed and the id can be copied. */
export const FAILURE_TOAST_MS = 0

/** Toasts `text`, which already names its request; a toast that shows the error id stays until it is dismissed. */
export function toastFailureText(deps: { toast: Pick<ToastPort, 'error'> }, text: DisplayText, trace: FailureTrace): void {
  if (shownErrorId(text, errorIdOf(trace))) deps.toast.error(text, FAILURE_TOAST_MS)
  else deps.toast.error(text)
}

type ToastDeps = { t: Translate, toast: Pick<ToastPort, 'error' | 'warning'> }

function toastOutcome(deps: ToastDeps, text: DisplayText, trace: FailureTrace): void {
  if (isAnsweredRefusal(trace) && deps.toast.warning) deps.toast.warning(text)
  else toastFailureText(deps, text, trace)
}

/** The name an item is shown under, or undefined when it has none. */
export type ItemNames = (id: string) => string | undefined

/** A lead that names its item: `key` with the item's name as `id`, or `unnamedKey` for an item without a name. */
export interface NamedLead { key: string, unnamedKey: string, names: ItemNames }

/** A lead key that takes the item's own `id`, or a `NamedLead`. */
export type ItemLead = string | NamedLead

/** The `NamedLead` of `names`, or the plain `key` when there are no names and the item's own `id` is its name. */
export function namedLead(key: string, unnamedKey: string, names?: ItemNames): ItemLead {
  return names ? { key, unnamedKey, names } : key
}

/** `lead` translated for the item `id`. */
export function itemLead(t: Translate, lead: ItemLead, id: string): string {
  if (typeof lead === 'string') return t(lead, { id })
  const name = lead.names(id)
  return name ? t(lead.key, { id: name }) : t(lead.unnamedKey)
}

/**
 * The last failure of `report` as `lead`, followed by the message of its answer and the error id of its request, see
 * `answeredMessage` and `failureText`; null when it has none.
 */
export function lastFailureText(t: Translate, report: EachReport<unknown>, lead: ItemLead): DisplayText | null {
  const last = [...report.results].reverse().find((item) => !item.ok)
  if (!last) return null
  return failureDisplay(t, answeredMessage(t, last, itemLead(t, lead, last.id)), last)
}

/** Whether the inline error of a failed run is an expected refusal the editor cannot retry, so it shows as a warning. */
export function lastFailureRefused(report: EachReport<unknown>): boolean {
  const last = [...report.results].reverse().find((item) => !item.ok)
  return last !== undefined && isAnsweredRefusal(last)
}

/** Toasts the failure of `item` as `lead`, see `lastFailureText`. */
export function toastItemFailure(deps: ToastDeps, item: EachItemResult<unknown>, lead: ItemLead): void {
  toastFailure(deps, answeredMessage(deps.t, item, itemLead(deps.t, lead, item.id)), item)
}

/**
 * Toasts, for a run that partly succeeded, how many records went through, followed by the last failed item of the
 * report that `skip` does not exclude; a run where nothing succeeded reports through the inline error instead.
 */
export function toastPartialFailure<I extends WithDeps>(lead: (input: I) => ItemLead, skip?: (item: EachItemResult<unknown>) => boolean): ActionStep<I, EachReport<unknown>> {
  return defineUiStep<I, EachReport<unknown>>('toast.partialFailure', (ctx) => {
    const report = ctx.result
    if (!report || report.failed === 0) return
    const last = [...report.results].reverse().find((item) => !item.ok && !skip?.(item))
    if (!last) return
    const { t } = ctx.input.deps
    const outcome = t('list.deletePartial', { done: report.succeeded, total: report.succeeded + report.failed })
    const failure = failureDisplay(t, answeredMessage(t, last, itemLead(t, lead(ctx.input), last.id)), last)
    toastOutcome(ctx.input.deps, withMessage(failure, (message) => `${outcome} ${message}`), last)
  })
}

/** Whether `report` has a failed item that `skip` does not exclude, which `toastPartialFailure` reports. */
export function hasReportedFailure(report: EachReport<unknown> | undefined, skip?: (item: EachItemResult<unknown>) => boolean): boolean {
  return report !== undefined && report.results.some((item) => !item.ok && !skip?.(item))
}

/**
 * Toasts the failed items of the report once per distinct reason: a single item as `lead`, several with the same reason
 * as `manyKey` with their count `n`, so that a run over many records does not stack one toast per record.
 */
export function toastFailureSummary<I extends WithDeps>(lead: (input: I) => ItemLead, manyKey: string): ActionStep<I, EachReport<unknown>> {
  return defineUiStep<I, EachReport<unknown>>('toast.failureSummary', (ctx) => {
    const report = ctx.result
    if (!report || report.failed === 0) return
    const { t } = ctx.input.deps
    const groups = new Map<string, EachItemResult<unknown>[]>()
    for (const item of report.results) {
      if (item.ok) continue
      const reason = answeredMessage(t, item, '')
      groups.set(reason, [...(groups.get(reason) ?? []), item])
    }
    for (const items of groups.values()) {
      const first = items[0]!
      if (items.length === 1) toastItemFailure(ctx.input.deps, first, lead(ctx.input))
      else toastFailure(ctx.input.deps, answeredMessage(t, first, t(manyKey, { n: items.length })), first)
    }
  })
}

/** `text` followed by `note` as a sentence of its own. */
export function withNote(text: string, note: string | undefined): string {
  if (!note) return text
  return `${text}${/[.!?]$/.test(text) ? ' ' : '. '}${note}`
}

/** `withNote` for a text that may carry a technical line, which stays after the note. */
export const withDisplayNote = (text: DisplayText, note: string | undefined): DisplayText => withMessage(text, (message) => withNote(message, note))

/** Toasts `message` as `failureText` words it for the failed request, with `note` after it; an answered 4xx refusal toasts as a warning. */
export function toastFailure(deps: ToastDeps, message: string, trace: FailureTrace, note?: string): void {
  toastOutcome(deps, withDisplayNote(failureDisplay(deps.t, message, trace), note), trace)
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

/**
 * The text of an action that ended in an unexpected throw, after `lead` when given, with the error id the browser
 * console logged it under; `null` for any other result.
 */
export function unexpectedText<R>(t: Translate, result: ActionResult<R>, lead?: string): DisplayText | null {
  if (result.ok || result.meta?.unexpected !== true) return null
  const message = lead ? `${lead} ${t('toast.unexpected')}` : t('toast.unexpected')
  const part = typeof result.meta.errorId === 'string' ? errorIdPart(t, { requestId: result.meta.errorId }) : undefined
  return part ? { message, technical: [part] } : message
}

/** Toasts `unexpectedText` for an action that ended in an unexpected throw; nothing for any other result. */
export function toastUnexpected<R>(deps: ActionDeps, result: ActionResult<R>, lead?: string): void {
  const text = unexpectedText(deps.t, result, lead)
  if (text === null) return
  const errorId = result.ok ? undefined : result.meta?.errorId
  toastFailureText(deps, text, typeof errorId === 'string' ? { requestId: errorId } : {})
}
