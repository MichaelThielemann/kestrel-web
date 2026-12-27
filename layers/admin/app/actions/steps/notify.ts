import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import type { ActionContext, ActionResult, ActionStep } from '#kestrel-core/app/utils/actions'
import {
  accountPartialText,
  answeredMessage,
  errorIdOf,
  errorIdPart,
  failureDisplay,
  isAnsweredRefusal,
  itemMessage,
  retryableMessage,
  withDetail,
  type FailureTrace,
  type AnswerNames,
} from '../../utils/api-failure'
import {
  compactText,
  fixOf,
  linesOf,
  messageOf,
  partsOf,
  shownErrorId,
  technicalOf,
  withMessage,
  type DisplayText,
  withFix,
  isUnworded,
} from '../../utils/display-text'
import { isStaleConflict, isVersionHidden, isVersionUnknown } from '../../utils/save-conflict'
import { passesByItself, pauseOf } from '../../utils/server-pause'
import { defineUiStep } from '../define'
import type { ActionDeps, BusyPort, EachItemResult, EachReport, ToastPort, Translate, WithDeps } from '../types'

export interface ToastErrorPick {
  key?: string
  message?: DisplayText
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

/** The timeout of a toast that stays until it is dismissed: 0, for what has to be read, such as a failure whose error id is copied or what a write corrected. A message with a `fix` stays without it. */
export const FAILURE_TOAST_MS = 0

/** Toasts `text`, which already names its request; a toast that shows the error id stays until it is dismissed. */
export function toastFailureText(
  deps: { toast: Pick<ToastPort, 'error'> },
  text: DisplayText,
  trace: FailureTrace,
): void {
  if (shownErrorId(text, errorIdOf(trace))) deps.toast.error(text, FAILURE_TOAST_MS)
  else deps.toast.error(text)
}

type ToastDeps = { t: Translate; toast: Pick<ToastPort, 'error' | 'warning'> }

function toastOutcome(deps: ToastDeps, text: DisplayText, trace: FailureTrace): void {
  const expected = isAnsweredRefusal(trace) || isVersionUnknown(trace) || passesByItself(pauseOf(trace))
  if (!expected || isUnworded(text) || !deps.toast.warning) toastFailureText(deps, text, trace)
  else if (shownErrorId(text, errorIdOf(trace))) deps.toast.warning(text, FAILURE_TOAST_MS)
  else deps.toast.warning(text)
}

/** Whether the request was not carried out because another account is signed in, which a dialog says. */
export const isAccountRefusal = (trace: Pick<FailureTrace, 'code'>): boolean => trace.code === 'ACCOUNT_CHANGED'

/** The name an item is shown under, or undefined when it has none. */
export type ItemNames = (id: string) => string | undefined

/** A lead that names its item: `key` with the item's name as `id`, or `unnamedKey` for an item without a name. */
export interface NamedLead {
  key: string
  unnamedKey: string
  names: ItemNames
}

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
 * `answeredMessage` and `failureDisplay`, or by why its version was refused; null when it has none.
 */
export function lastFailureText(
  t: Translate,
  report: EachReport<unknown>,
  lead: ItemLead,
  names?: AnswerNames,
): DisplayText | null {
  const last = [...report.results].reverse().find((item) => !item.ok)
  if (!last) return null
  const led = itemLead(t, lead, last.id)
  if (isStaleConflict(last))
    return { message: withDetail(t, led, t('list.statusStale')), fix: t('editor.deleteStale.fix') }
  if (isVersionHidden(last)) return answeredMessage(t, last, led)
  if (isVersionUnknown(last))
    return { message: withDetail(t, led, t('list.statusVersionUnknown')), fix: t('list.statusVersionUnknown.fix') }
  return failureDisplay(t, answeredMessage(t, last, led, names), last)
}

/** Whether the inline error of a failed run is an expected refusal the editor cannot retry, so it shows as a warning. */
export function lastFailureRefused(report: EachReport<unknown>): boolean {
  const last = [...report.results].reverse().find((item) => !item.ok)
  return last !== undefined && (isAnsweredRefusal(last) || isVersionUnknown(last))
}

/**
 * Toasts, for a run that partly succeeded, how many records went through, followed by the last failed item of the
 * report that `skip` does not exclude; a run where nothing succeeded reports through the inline error instead.
 */
export function toastPartialFailure<I extends WithDeps>(
  lead: (input: I) => ItemLead,
  skip?: (item: EachItemResult<unknown>) => boolean,
): ActionStep<I, EachReport<unknown>> {
  return defineUiStep<I, EachReport<unknown>>('toast.partialFailure', (ctx) => {
    const report = ctx.result
    if (!report || report.failed === 0) return
    const last = [...report.results].reverse().find((item) => !item.ok && !skip?.(item))
    if (!last) return
    const { t } = ctx.input.deps
    const outcome = t('list.deletePartial', { done: report.succeeded, total: report.succeeded + report.failed })
    const named = itemLead(t, lead(ctx.input), last.id)
    const failure = failureDisplay(t, itemMessage(t, last, named, { collection: ctx.input.deps.collectionLabel }), last)
    toastOutcome(
      ctx.input.deps,
      withMessage(failure, (message) => `${outcome} ${message}`),
      last,
    )
  })
}

/** Whether `report` has a failed item that `skip` does not exclude, which `toastPartialFailure` reports. */
export function hasReportedFailure(
  report: EachReport<unknown> | undefined,
  skip?: (item: EachItemResult<unknown>) => boolean,
): boolean {
  return report !== undefined && report.results.some((item) => !item.ok && !skip?.(item))
}

/** Why `item` failed, as one sentence without its error id: a save elsewhere since the list was read, the refusal, the request to try again, or the failed request. */
export function itemReason(t: Translate, item: EachItemResult<unknown>): DisplayText {
  const partial = accountPartialText(t, item.code)
  if (partial !== undefined) return failureDisplay(t, partial, item, { id: false })
  if (isStaleConflict(item)) return { message: t('list.statusStale'), fix: t('list.statusStale.fix') }
  if (isVersionUnknown(item))
    return { message: t('list.statusVersionUnknown'), fix: t('list.statusVersionUnknown.fix') }
  if (item.retryable && item.reached !== false && !isAnsweredRefusal(item)) return retryableMessage(t, item.details)
  return failureDisplay(t, answeredMessage(t, item, ''), item, { id: false })
}

/** `itemReason` with the error id of a failure that is not an expected refusal as its technical segment. */
export function itemReasonDisplay(t: Translate, item: EachItemResult<unknown>): DisplayText {
  const reason = itemReason(t, item)
  const unworded = typeof reason === 'string' ? undefined : reason.unworded
  const id = isAnsweredRefusal(item) && !unworded ? undefined : errorIdPart(t, item)
  return id
    ? compactText({
        message: messageOf(reason),
        fix: fixOf(reason),
        technical: [...technicalOf(reason), id],
        ...(unworded ? { unworded } : {}),
      })
    : reason
}

/** `text` followed by `note` as a sentence of its own. */
export function withNote(text: string, note: string | undefined): string {
  if (!note) return text
  return `${text}${/[.!?]$/.test(text) ? ' ' : '. '}${note}`
}

/** `withNote` for a text that may carry a technical line, which stays after the note. */
export const withDisplayNote = (text: DisplayText, note: string | undefined): DisplayText =>
  note ? withMessage(text, (message) => withNote(message, note)) : text

/** Toasts `message` as `failureDisplay` words it for the failed request, with `note` after it; an answered 4xx refusal toasts as a warning. */
export function toastFailure(
  deps: ToastDeps,
  message: DisplayText,
  trace: FailureTrace,
  note?: string,
  fix?: string,
): void {
  toastOutcome(deps, withDisplayNote(withFix(failureDisplay(deps.t, message, trace), fix), note), trace)
}

type DoneTone = 'success' | 'info' | 'warning'

/**
 * Toasts `done` and what was `corrected` in the process as one toast, or either of them alone; `null` stands for nothing
 * to say. A correction stays until it is dismissed, since nothing else says it, and so does `done` where it names
 * something line by line or says what to do. A port without `warning` shows one as `info`.
 */
export function toastDone(
  { t, toast }: { t: Translate; toast: Pick<ToastPort, 'success' | 'info' | 'warning'> },
  done: DisplayText | null,
  corrected: DisplayText | null,
  tone: DoneTone = 'success',
): unknown {
  const say = (...said: Parameters<ToastPort['info']>): unknown =>
    tone === 'warning' && toast.warning
      ? toast.warning(...said)
      : toast[tone === 'success' ? 'success' : 'info'](...said)
  const named = done === null ? [] : linesOf(done)
  const fix = done === null ? undefined : fixOf(done)
  if (corrected === null)
    return done === null ? undefined : named.length > 0 || fix !== undefined ? say(done, FAILURE_TOAST_MS) : say(done)
  const { places: _places, ...said } = partsOf(corrected)
  if (done === null) return toast.info(compactText(said), FAILURE_TOAST_MS)
  const lead = t('corrections.alongLead')
  const fixes = [fix, fixOf(said)].filter((part) => part !== undefined)
  const both = { ...said, ...(fixes.length > 0 ? { fix: fixes.join(' ') } : {}) }
  if (named.length > 0)
    return say({ ...both, message: messageOf(done), lines: [...named, lead, ...linesOf(said)] }, FAILURE_TOAST_MS)
  return say({ ...both, message: withNote(messageOf(done), lead) }, FAILURE_TOAST_MS)
}

/**
 * Toasts the message `pick` names, followed by what is `listed` with a line for each, together with what `corrected`
 * answers, see `toastDone`.
 */
export function toastSuccess<I extends WithDeps, R = unknown>(
  pick: (ctx: ActionContext<I, R>) => {
    key: string
    params?: Record<string, unknown>
    listed?: { lead: string; lines: readonly string[]; fix?: string }
    tone?: Exclude<DoneTone, 'success'>
  } | null,
  corrected?: (ctx: ActionContext<I, R>) => DisplayText | null,
): ActionStep<I, R> {
  return defineUiStep<I, R>('toast.success', (ctx) => {
    const message = pick(ctx)
    const { deps } = ctx.input
    const said = message && deps.t(message.key, message.params)
    const listed = message?.listed
    toastDone(
      deps,
      said !== null && listed
        ? compactText({
            message: withNote(said, listed.lead),
            lines: [...listed.lines],
            ...(listed.fix === undefined ? {} : { fix: listed.fix }),
          })
        : said,
      corrected?.(ctx) ?? null,
      message?.tone,
    )
  })
}

export function toastError<I extends WithDeps, R = unknown>(
  pick: (ctx: ActionContext<I, R>) => ToastErrorPick | null,
): ActionStep<I, R> {
  return defineUiStep<I, R>('toast.error', (ctx) => {
    const picked = pick(ctx)
    if (!picked) return
    const { t } = ctx.input.deps
    const lead = picked.key ? t(picked.key, picked.params) : ''
    const text = picked.retryable ? retryableMessage(t, picked.details, lead) : picked.message || lead
    if (!text) return
    toastFailure(ctx.input.deps, text, picked, picked.note)
  })
}

export function toastSummary<I extends WithDeps, R = unknown>(
  pick: (ctx: ActionContext<I, R>) => {
    report: EachReport<unknown>
    successKey: string
    params?: Record<string, unknown>
  },
): ActionStep<I, R> {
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
