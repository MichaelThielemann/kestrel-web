import type { ApiErrorDetails, ReferenceTo } from '#kestrel-admin/types/api'
import { toApiError, UNREACHED_MESSAGE } from '#kestrel-core/app/utils/api-error'
import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'
import { hasUnsavedChanges } from '../composables/useUnsavedGuard'
import { compactText, plainText, type DisplayText, type FailureParts, type TechnicalPart } from './display-text'
import { reasonText, seesServerDetail } from './reason-text'
import { referrersOf } from './references'
import { blockText } from './workflow-transitions'

export const withRunId = (message: string, status: number, runId?: string): string =>
  status >= 500 && runId ? `${message} (${runId})` : message

/** What a failure message names so that its request can be found in the kestrel or the proxy log. */
export interface FailureTrace {
  status?: number
  requestId?: string
  runId?: string
  reached?: boolean
  /** `TIMEOUT` with status 0 marks a request the browser stopped waiting for. */
  code?: string
  /** The step that ran when the request failed. */
  step?: string
  details?: Pick<ApiErrorDetails, 'reason' | 'pipeline' | 'field' | 'path'>
}

/** Whether the request failed because no answer came in time: a 504, or a browser timeout with status 0. A 408 is not one: there the request body did not arrive in time. */
export function answerTimedOut(trace: FailureTrace): boolean {
  const status = trace.status ?? 0
  return status === 504 || (status === 0 && trace.code === 'TIMEOUT')
}

function hintKey(trace: FailureTrace): string {
  if (answerTimedOut(trace)) return 'error.lateAnswer'
  return trace.status === 408 ? 'error.notReceived' : 'error.unreached'
}

/** Whether kestrel or the host server refused the request with a 4xx answer, an expected case that needs no error id. */
export function isAnsweredRefusal(trace: FailureTrace): boolean {
  const status = trace.status ?? 0
  return trace.reached !== false && status >= 400 && status < 500
}

const answeredByProxy = (trace: FailureTrace): boolean => (trace.status ?? 0) > 0 && !answerTimedOut(trace) && trace.status !== 408

/** Whether kestrel rolled the request back because its atomic group ran out of time. */
export const isScopeTimeout = (trace: FailureTrace): boolean => trace.reached !== false && trace.details?.reason === 'scope-timeout'

/** The error id of the request behind `trace`, which a support report names: its request id, else its run id. */
export const errorIdOf = (trace: Pick<FailureTrace, 'requestId' | 'runId'>): string | undefined => trace.requestId ?? trace.runId

/** The error id of `trace` as a labelled technical segment; undefined when the request has none. */
export function errorIdPart(t: Translate, trace: FailureTrace): TechnicalPart | undefined {
  const id = errorIdOf(trace)
  return id ? { text: t('error.idSegment', { id }), errorId: id } : undefined
}

function scopeTimeoutParts(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions): FailureParts {
  const id = errorIdPart(t, trace)
  const hint = options.save ? (id ? 'error.scopeTimeoutSaveHint' : 'error.scopeTimeoutSaveHintNoId') : (id ? 'error.scopeTimeoutHint' : 'error.scopeTimeoutHintNoId')
  const technical: TechnicalPart[] = []
  if (trace.details?.pipeline) technical.push({ text: t('error.scopeTimeoutPipeline', { pipeline: trace.details.pipeline }) })
  if (trace.step) technical.push({ text: t('error.scopeTimeoutStep', { step: trace.step }) })
  if (id && options.id !== false) technical.push(id)
  const lead = message ? `${withoutFinalPeriod(message)}. ` : ''
  return technical.length ? { message: `${lead}${t(hint)}`, technical } : { message: `${lead}${t(hint)}` }
}

function failureReference(t: Translate, trace: FailureTrace, showId: boolean): string {
  const id = showId ? errorIdOf(trace) : undefined
  const parts: string[] = []
  if (trace.reached === false && (trace.status ?? 0) === 0 && !(id && answerTimedOut(trace))) parts.push(t('error.noAnswer'))
  if (id) parts.push(t('error.id', { id }))
  if (parts.length === 0 && trace.reached === false && !answeredByProxy(trace)) parts.push(t('error.noAnswer'))
  return parts.join(' · ')
}

/** The message without its final full stop, for joining it with a hint. */
export const withoutFinalPeriod = (message: string): string => message.replace(/\.$/, '')

/** What `failureText` leaves out or adds. */
export interface FailureTextOptions {
  /** False when the error id is shown elsewhere, such as by a copy button next to the text. */
  id?: boolean
  /** The failed request saved the open form, so its next step is to save again. */
  save?: boolean
  /** False for the error id in brackets after the message; a display otherwise gets it as a technical segment, with its copy button. */
  idApart?: boolean
}

const FIX_KEYS: Readonly<Record<string, CatalogKey>> = {
  SIGNED_OUT: 'account.write.signedOutFix',
  ACCOUNT_UNCHECKED: 'account.write.uncheckedFix',
}

function fixKey(trace: FailureTrace): CatalogKey | undefined {
  if (trace.code === 'ACCOUNT_REFUSED') return seesServerDetail() ? 'account.write.refusedFix' : 'account.write.refusedFixAsk'
  return trace.code !== undefined && Object.hasOwn(FIX_KEYS, trace.code) ? FIX_KEYS[trace.code] : undefined
}

/**
 * A failure message for an editor, as its sentence and its technical segments. An answered 4xx refusal reads as its message alone, with a generic sentence when
 * there is none; the HTTP status never appears. Any other failure is followed by the error id of its request, the
 * support reference of an unexpected error. When no server answered the request, the message is followed by the
 * note that the request did not reach the server or was refused in front of it, after a timeout or a 504 that the
 * server may still have processed it, and after a 408 that its body did not arrive in time. A request kestrel
 * refused because the session expired reads, without the message or the error id, as the request to sign in again
 * in another tab while unsaved changes keep the view open, and only as the expired session once the admin client
 * has left the view for the sign-in page. An atomic group that ran out of time reads as the message and the next step,
 * to save again with `options.save` and to try again otherwise, with the pipeline, the step and the error id as the
 * technical segments apart from it; no other failure has any.
 */
export function failureParts(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions = {}): FailureParts {
  const parts = referenceParts(t, message, trace, options)
  const worded = trace.reached === false || parts.fix !== undefined ? null : reasonText(t, trace)
  if (worded?.fix === undefined || !parts.message.includes(withoutFinalPeriod(worded.message))) return parts
  return { ...parts, fix: worded.fix }
}

function referenceParts(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions): FailureParts {
  if (trace.code === 'UNAUTHENTICATED' && trace.reached !== false) return { message: t(hasUnsavedChanges() ? 'error.sessionExpired' : 'error.sessionExpiredShort') }
  if (trace.code === 'ACCOUNT_CHANGED') return { message, silent: true }
  if (isAnsweredRefusal(trace)) {
    const fix = fixKey(trace)
    return { message: message || t('error.refused'), ...(fix ? { fix: t(fix) } : {}) }
  }
  if (isScopeTimeout(trace)) return scopeTimeoutParts(t, message, trace, options)
  const id = options.idApart && options.id !== false ? errorIdPart(t, trace) : undefined
  if (id) return { message: failureSentence(t, message, trace, { ...options, id: false }), technical: [id] }
  return { message: failureSentence(t, message, trace, options) }
}

/** `failureParts` for a toast, an alert or a progress row, with the error id apart unless `idApart` is false: a plain string unless the failure has technical segments. */
export const failureDisplay = (t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions = {}): DisplayText =>
  compactText(failureParts(t, message, trace, { ...options, idApart: options.idApart ?? true }))

/** `failureParts` in one line, for a place that takes only a string. */
export const failureText = (t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions = {}): string =>
  plainText(failureParts(t, message, trace, options))

function failureSentence(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions): string {
  const reference = failureReference(t, trace, options.id !== false)
  if (trace.reached === false) {
    const filled = t(hintKey(trace), { reference })
    const hint = !reference ? filled.replace(/\s*\(\)$/, '.') : options.id === false ? filled.replace(/\)$/, ').') : filled
    const context = message === UNREACHED_MESSAGE ? '' : withoutFinalPeriod(message)
    return context ? t('error.withHint', { message: context, hint }) : hint
  }
  if (!reference) return message || t('error.requestFailed')
  const lead = message ? withoutFinalPeriod(message) : withoutFinalPeriod(t('error.requestFailed'))
  return t('error.withReference', { message: lead, reference })
}

const STATUS_KEYS: Readonly<Record<number, CatalogKey>> = {
  401: 'error.status.401',
  403: 'error.status.403',
  404: 'error.status.404',
  413: 'error.status.413',
  415: 'error.status.415',
  429: 'error.status.429',
}

/** The catalog's sentence for an answer of status 401, 403, 404, 413, 415 or 429; undefined for any other. */
export const statusSentence = (t: Translate, status: number): string | undefined =>
  Object.hasOwn(STATUS_KEYS, status) ? t(STATUS_KEYS[status]!) : undefined

const BARE_STATUS_PHRASE = /^(?:bad request|unauthorized|forbidden|not found|conflict|unprocessable (?:entity|content)|payload too large|unsupported media type|too many requests)\.?$/i

const uniqueReferrers = (refs: readonly ReferenceTo[]): number => new Set(refs.map((r) => `${r.type}/${r.id}`)).size

const REASON_KEYS: Readonly<Record<string, CatalogKey>> = {
  'scope-timeout': 'error.reason.scopeTimeout',
  state: 'workflow.blocked.state',
  comment: 'workflow.commentMissing',
}

const MODULE_PREFIX = /^[a-z][\w-]*(?:\/[\w-]+)?:\s+/

/** A message of a kestrel answer as the admin shows it: without the `module:` or `scope/module:` prefix in front. */
export function serverDetail(message: string): string {
  return message.replace(MODULE_PREFIX, '').trim()
}

const PARTIAL_ACCOUNT_KEYS: Readonly<Record<string, CatalogKey>> = {
  ACCOUNT_CHANGED: 'account.write.changedPartial',
  ACCOUNT_STALE: 'account.write.changedPartial',
  ACCOUNT_REFUSED: 'account.write.refusedPartial',
  SIGNED_OUT: 'account.write.signedOutPartial',
  ACCOUNT_UNCHECKED: 'account.write.uncheckedPartial',
}

/** Why a request was held back for the account, without saying what that left unsaved, for a run in which other items went through; undefined for any other failure. */
export function accountPartialText(t: Translate, code: string | undefined): string | undefined {
  const key = code !== undefined && Object.hasOwn(PARTIAL_ACCOUNT_KEYS, code) ? PARTIAL_ACCOUNT_KEYS[code] : undefined
  return key === undefined ? undefined : t(key)
}

/** `answeredMessage` for one item of a run over several, where an account refusal says no more than `accountPartialText`. */
export function itemMessage(t: Translate, item: Parameters<typeof answeredMessage>[1] & { code?: string }, lead: string): string {
  const partial = accountPartialText(t, item.code)
  return partial === undefined ? answeredMessage(t, item, lead) : withDetail(t, lead, partial)
}

/**
 * `lead`, the translated text that names what failed, followed by the message of the answer as `serverDetail`
 * shows it, or by the catalog's wording of a `details.reason` it knows as a sentence of its own; `lead` alone when the answer carries no
 * message, when the answer is a 5xx or a bare status phrase, or when no server answered the request. A 409 that names the records referring to the target reads as the number of those records. An answer with a
 * status of 401, 403, 404, 413, 415 or 429 and no known reason reads as the catalog's sentence for that status
 * in place of the English text of the server.
 */
export function answeredMessage(t: Translate, err: { message?: string, status?: number, reached?: boolean, step?: string, details?: ApiErrorDetails }, lead: string): string {
  if (err.reached === false) return withDetail(t, lead, '')
  const reason = err.details?.reason
  if (reason === 'blocked' && err.details?.code !== undefined) {
    const why = blockText({ code: err.details.code, ...(err.details.details === undefined ? {} : { details: err.details.details }) }, t)
    return lead ? t('error.leadReason', { lead: withoutFinalPeriod(lead.replace(/:$/, '')), reason: why }) : why
  }
  const key = reason !== undefined && Object.hasOwn(REASON_KEYS, reason) ? REASON_KEYS[reason] : undefined
  if (key) return lead ? t('error.leadReason', { lead: withoutFinalPeriod(lead.replace(/:$/, '')), reason: t(key) }) : t(key)
  const worded = reasonText(t, err)
  if (worded) return withDetail(t, lead, worded.message)
  const status = err.status ?? 0
  if (status === 409) {
    const referrers = uniqueReferrers(referrersOf(err.details))
    if (referrers > 0) return withDetail(t, lead, t(referrers === 1 ? 'error.referenced_one' : 'error.referenced_other', { n: referrers }))
  }
  const sentence = statusSentence(t, status)
  if (sentence !== undefined) return withDetail(t, lead, sentence)
  if (status >= 500 || !err.message) return withDetail(t, lead, '')
  const detail = serverDetail(err.message)
  return withDetail(t, lead, BARE_STATUS_PHRASE.test(detail) ? '' : detail)
}

/** `lead` followed by `detail` as given, without `serverDetail`'s prefix removal; `lead` alone, with a closing colon turned into a period, without a detail. */
export function withDetail(t: Translate, lead: string, detail: string): string {
  if (!detail) return lead.replace(/:$/, '.')
  return lead ? t('error.detail', { lead: lead.replace(/[.:]$/, ''), detail }) : detail
}

/**
 * The text an inline error display shows for anything a request threw: `lead` and the message of the answer as
 * `answeredMessage` joins them, with the error id as `failureText` adds it.
 */
export function apiErrorText(t: Translate, e: unknown, lead: string): string {
  const err = toApiError(e)
  return failureText(t, answeredMessage(t, err, lead), err)
}

/** `apiErrorText` with the error id and any other technical segment kept apart, for a display that renders them. */
export function apiErrorDisplay(t: Translate, e: unknown, lead: string): DisplayText {
  const err = toApiError(e)
  return failureDisplay(t, answeredMessage(t, err, lead), err)
}

/**
 * The message of a failure kestrel marks as worth retrying: the wait the answer names, or the request to try again.
 * An atomic group that ran out of time (`details.reason` `scope-timeout`) reads as its own sentence instead, since a
 * second attempt would run just as long.
 */
export const retryableMessage = (t: Translate, details?: ApiErrorDetails): string => {
  if (details?.reason === 'scope-timeout') return t('error.reason.scopeTimeout')
  const seconds = details?.retryAfterSeconds
  return typeof seconds === 'number' && seconds > 0 ? t('editor.retryableIn', { seconds }) : t('editor.retryable')
}
