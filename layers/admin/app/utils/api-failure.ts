import type { ApiErrorDetails, ReferenceTo } from '#kestrel-admin/types/api'
import { toApiError, UNREACHED_MESSAGE } from '#kestrel-core/app/utils/api-error'
import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'
import { hasUnsavedChanges } from '../composables/useUnsavedGuard'
import { humanizeFieldName } from './humanize'
import {
  placesOf,
  compactText,
  fixOf,
  messageOf,
  plainText,
  technicalOf,
  type DisplayText,
  type FailureParts,
  type TechnicalPart,
  linesOf,
  withFix,
  withMessage,
} from './display-text'
import { isWordedReason, reasonText, seesServerDetail, type ReasonText } from './reason-text'
import { unexpectedServerError } from './server-error'
import { referrersOf } from './references'
import { refusalLines, type RefusalLines } from './refusal-lines'
import { blockFix, blockText } from './workflow-transitions'
import { languageRefusal } from './language-refusal'
import { isPauseReason, pauseOf, pauseText, type PauseTrace } from './server-pause'
import { isVersionHidden, isVersionUnknown } from './save-conflict'
import { causeAndFix } from './validation-text'

export const withRunId = (message: string, status: number, runId?: string): string =>
  status >= 500 && runId ? `${message} (${runId})` : message

/** That the outcome of a write is unknown, named for its object, and where to look before trying again. */
export interface OutcomeWords {
  message: string
  fix: string
}

/** A write the catalog has words for under `outcome.`, should its answer be missing. */
export type OutcomeName =
  | 'userCreate'
  | 'userDelete'
  | 'entryCreate'
  | 'entryDelete'
  | 'unnamedEntryDelete'
  | 'translationDelete'
  | 'folderCreate'
  | 'folderDelete'
  | 'fileUpload'
  | 'fileReplace'
  | 'fileChange'
  | 'fileDelete'
  | 'trashPurge'
  | 'filesRestore_one'
  | 'filesRestore_other'
  | 'duplicate'
  | 'publish'
  | 'unpublish'
  | 'workflowRun'
  | 'workflowSchedule'
  | 'workflowUnschedule'
  | 'textsSave'
  | 'framingSave'
  | 'jobRemove'
  | 'fileMove'
  | 'folderMove'
  | 'redirectRemove'
  | 'signOut'
  | 'sessionEnd'
  | 'passwordChange'
  | 'factorReset'
  | 'userUpdate'
  | 'userPassword'
  | 'userActivate'
  | 'userDeactivate'
  | 'publishAll'
  | 'renderRetry'
  | 'rerender'
  | 'filesExport'
  | 'publicRepair'
  | 'snapshot'
  | 'backupRestore'
  | 'migrations'
  | 'refsRebuild'
  | 'linksRebuild'
  | 'pathsRebuild'
  | 'imagesPrune'
  | 'imagesRetry'
  | 'imagesRegister'
  | 'imagesSync'
  | 'reconcileDelete'
  | 'mediaStrip'
  | 'eventsRetryAll'
  | 'eventRetry'
  | 'eventAbandon'
  | 'jobStart'
  | 'jobCancel'
  | 'jobRetry'
  | 'exportStart'
  | 'exportCancel'
  | 'importCheck'
  | 'importConfirm'
  | 'importCancel'
  | 'importRetry'
  | 'importUpload'
  | 'inbox'
  | 'listStatus'
  | 'translationCurrent'
  | 'revisionRestore'
  | 'revisionLabel'
  | 'entryRestore'
  | 'folderRename'
  | 'fileRename'
  | 'fileTexts'
  | 'fileProvenance'
  | 'fileFraming'
  | 'copyRemove'
  | 'copyWrite'

/** The catalog's words for a write of `name` with no answer, for `FailureTrace.unknown`. */
export const outcomeWords = (t: Translate, name: OutcomeName, params?: Record<string, unknown>): OutcomeWords => ({
  message: t(`outcome.${name}`, params),
  fix: t(`outcome.${name}.fix`, params),
})

/** What a failure message names so that its request can be found in the kestrel or the proxy log. */
export interface FailureTrace {
  status?: number
  requestId?: string
  runId?: string
  reached?: boolean
  write?: boolean
  /** The caller's words for this write, should no answer to it have come. */
  outcome?: OutcomeWords
  /** `TIMEOUT` with status 0 marks a request the browser stopped waiting for. */
  code?: string
  /** The step that ran when the request failed. */
  step?: string
  details?: Pick<ApiErrorDetails, 'reason' | 'pipeline' | 'field' | 'path'>
  /** The server asks to repeat the request, which says why it failed. */
  retryable?: boolean
}

/** Whether the request failed because no answer came in time: a 504, or a browser timeout with status 0. A 408 is not one: there the request body did not arrive in time. */
export function answerTimedOut(trace: FailureTrace): boolean {
  const status = trace.status ?? 0
  return status === 504 || (status === 0 && trace.code === 'TIMEOUT')
}

/** Whether nobody knows if the server carried the request out: no answer came from kestrel or the host server, or none came in time. A write left unsent (`isVersionUnknown`) is none of these. */
export function lacksAnswer(trace: FailureTrace): boolean {
  if (isVersionUnknown(trace)) return false
  const status = trace.status ?? 0
  return (trace.reached === false && (status === 0 || status >= 500)) || answerTimedOut(trace)
}

/** Whether kestrel or the host server refused the request with a 4xx answer, an expected case that needs no error id. */
export function isAnsweredRefusal(trace: FailureTrace): boolean {
  const status = trace.status ?? 0
  return trace.reached !== false && status >= 400 && status < 500
}

/** Whether kestrel rolled the request back because its atomic group ran out of time. */
export const isScopeTimeout = (trace: FailureTrace): boolean =>
  trace.reached !== false && trace.details?.reason === 'scope-timeout'

/**
 * Whether the server itself answered with a status of 500 or above and nothing says why: no `details.reason`, no
 * request to repeat it, and not a time limit.
 */
export function isUnexpectedServerError(trace: FailureTrace): boolean {
  return (
    (trace.status ?? 0) >= 500 &&
    trace.reached !== false &&
    !answerTimedOut(trace) &&
    !trace.details?.reason &&
    trace.retryable !== true
  )
}

/** `text` with `fix`, the next step of the place that shows it, unless `text` names one already or `trace` is an answer of `isUnexpectedServerError`. */
export const withOwnFix = (text: DisplayText, trace: FailureTrace, fix: string): DisplayText =>
  fixOf(text) !== undefined || isUnexpectedServerError(trace) ? text : withFix(text, fix)

const withCause = (t: Translate, said: string, block: ReasonText): string =>
  said.includes(withoutFinalPeriod(block.message)) ? said : withDetail(t, said, block.message)

/** Why a write is refused to an account that does not see when the record was last changed, led by `lead`, and what helps; the key of the field only for who manages the system. */
export const versionHiddenText = (t: Translate, lead = ''): FailureParts => ({
  message: withDetail(t, lead, t('error.versionHidden')),
  fix: t(seesServerDetail() ? 'error.versionHidden.fixManager' : 'error.versionHidden.fix'),
})

/** `versionHiddenText` as one text, for the hint of a control that is locked for it. */
export function versionHiddenReason(t: Translate): string {
  const { message, fix } = versionHiddenText(t)
  return fix === undefined ? message : causeAndFix(t, message, fix)
}

/** Whether nobody knows if a write took effect; an atomic group that ran out of time is known to have been rolled back. */
export const isOutcomeUnknown = (trace: FailureTrace): boolean =>
  trace.write === true && lacksAnswer(trace) && !isScopeTimeout(trace)

/** The error id of the request behind `trace`, which a support report names: its request id, else its run id. */
export const errorIdOf = (trace: Pick<FailureTrace, 'requestId' | 'runId'>): string | undefined =>
  trace.requestId ?? trace.runId

/** The error id of `trace` as a labelled technical segment; undefined when the request has none. */
export function errorIdPart(t: Translate, trace: FailureTrace): TechnicalPart | undefined {
  const id = errorIdOf(trace)
  return id ? { text: t('error.idSegment', { id }), errorId: id } : undefined
}

function scopeTimeoutParts(
  t: Translate,
  message: string,
  trace: FailureTrace,
  options: FailureTextOptions,
): FailureParts {
  const id = errorIdPart(t, trace)
  const fix = t(
    options.save
      ? id
        ? 'error.scopeTimeoutSaveFix'
        : 'error.scopeTimeoutSaveFixNoId'
      : id
        ? 'error.scopeTimeoutFix'
        : 'error.scopeTimeoutFixNoId',
  )
  const technical: TechnicalPart[] = []
  if (trace.details?.pipeline)
    technical.push({ text: t('error.scopeTimeoutPipeline', { pipeline: trace.details.pipeline }) })
  if (trace.step) technical.push({ text: t('error.scopeTimeoutStep', { step: trace.step }) })
  if (id && options.id !== false) technical.push(id)
  const lead = message ? `${withoutFinalPeriod(message)}.` : t('error.reason.scopeTimeout')
  const said = options.save ? `${lead} ${t('error.scopeTimeoutKept')}` : lead
  return technical.length ? { message: said, fix, technical } : { message: said, fix }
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
  /** The message gives the cause already, so an unexpected server error adds none. */
  causeStated?: boolean
}

const FIX_KEYS: Readonly<Record<string, CatalogKey>> = {
  SIGNED_OUT: 'account.write.signedOutFix',
  ACCOUNT_UNCHECKED: 'account.write.uncheckedFix',
}

function fixKey(trace: FailureTrace): CatalogKey | undefined {
  if (trace.code === 'ACCOUNT_REFUSED')
    return seesServerDetail() ? 'account.write.refusedFix' : 'account.write.refusedFixAsk'
  return trace.code !== undefined && Object.hasOwn(FIX_KEYS, trace.code) ? FIX_KEYS[trace.code] : undefined
}

/**
 * A failure message for an editor, as its sentence and its technical segments. An answered 4xx refusal reads as its message alone, with a generic sentence when
 * there is none; the HTTP status never appears. Any other failure is followed by the error id of its request. An answer of `isUnexpectedServerError` states, after what failed, the one
 * cause of `unexpectedServerError`, with its pointer to the server log for accounts that may manage the system and
 * its fix for anybody else. Where something in front of the server refused the request (a status below
 * 500 with `reached: false`), the message is followed by that refusal, or by why the body was not taken (408, 413).
 * Where no answer came (status 0, a 5xx in front of the server, or a timeout) it is followed by the one cause and fix;
 * for a write the message is replaced, since it would claim a failure nobody knows of, by the statement that the
 * outcome is unknown, in the words of `trace.outcome` where given. The fix stands apart, and the HTTP status of a
 * proxy shows as a technical segment to accounts that may manage the system only. A request kestrel
 * refused because the session expired reads, without the message or the error id, as the request to sign in again
 * in another tab while unsaved changes keep the view open, and only as the expired session once the admin client
 * has left the view for the sign-in page. An atomic group that ran out of time reads as the message and the next step,
 * to save again with `options.save` and to try again otherwise, with the pipeline, the step and the error id as the
 * technical segments apart from it; no other failure has any.
 */
export function failureParts(
  t: Translate,
  said: DisplayText,
  trace: FailureTrace,
  options: FailureTextOptions = {},
): FailureParts {
  const parts = referenceParts(t, messageOf(said), trace, options)
  const worded = isCut(trace) || parts.fix !== undefined ? null : reasonText(t, trace)
  if (worded?.fix === undefined || !parts.message.includes(withoutFinalPeriod(worded.message)))
    return carrying(t, parts, said, trace, options)
  return carrying(t, { ...parts, fix: worded.fix }, said, trace, options)
}

function carrying(
  t: Translate,
  parts: FailureParts,
  said: DisplayText,
  trace: FailureTrace,
  options: FailureTextOptions,
): FailureParts {
  const fix = isOutcomeUnknown(trace)
    ? parts.fix
    : trace.reached === false
      ? (fixOf(said) ?? parts.fix)
      : (parts.fix ?? fixOf(said))
  const unworded = typeof said === 'string' ? undefined : said.unworded
  const id = unworded && options.id !== false && isAnsweredRefusal(trace) ? errorIdPart(t, trace) : undefined
  const technical = [...technicalOf(said), ...(parts.technical ?? [])]
  if (id && !technical.some((part) => part.errorId)) technical.push(id)
  const lines = linesOf(said)
  const message = lines.length && !messageOf(said) ? '' : parts.message
  const places = placesOf(said)
  const blocks = typeof said !== 'string' && message === said.message && fix === said.fix ? said.blocks : undefined
  return {
    ...parts,
    message,
    ...(blocks ? { blocks } : {}),
    ...(lines.length ? { lines } : {}),
    ...(fix === undefined ? {} : { fix }),
    ...places,
    ...(technical.length ? { technical } : {}),
    ...(unworded ? { unworded } : {}),
  }
}

const isCut = (trace: FailureTrace): boolean =>
  (trace.reached === false && !isVersionUnknown(trace)) || isOutcomeUnknown(trace)

function referenceParts(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions): FailureParts {
  if (trace.code === 'UNAUTHENTICATED' && trace.reached !== false)
    return hasUnsavedChanges() ? sessionExpiredParts(t) : { message: t('error.sessionExpiredShort') }
  if (trace.code === 'ACCOUNT_CHANGED') return { message, silent: true }
  if (isCut(trace)) return unreachedParts(t, message, trace, options)
  if (isAnsweredRefusal(trace)) {
    const fix = fixKey(trace)
    return { message: message || t('error.refused'), ...(fix ? { fix: t(fix) } : {}) }
  }
  if (isVersionUnknown(trace)) return { message: message || t('error.requestFailed') }
  if (isScopeTimeout(trace)) return scopeTimeoutParts(t, message, trace, options)
  if (pauseOf(trace)) return { message: message || t('error.requestFailed') }
  const block = !options.causeStated && isUnexpectedServerError(trace) ? unexpectedServerError(t) : undefined
  const said = block ? withCause(t, message || t('error.requestFailed'), block) : message
  const fix = block?.fix === undefined ? {} : { fix: block.fix }
  const id = options.idApart && options.id !== false ? errorIdPart(t, trace) : undefined
  if (id) return { message: failureSentence(t, said, trace, { ...options, id: false }), ...fix, technical: [id] }
  return { message: failureSentence(t, said, trace, options), ...fix }
}

/** That the session expired, and to sign in again in another tab. */
export const sessionExpiredParts = (t: Translate): FailureParts => ({
  message: t('error.sessionExpired'),
  fix: t('error.sessionExpired.fix'),
})

/** `failureParts` for a toast, an alert or a progress row, with the error id apart unless `idApart` is false: a plain string unless the failure has technical segments. */
export const failureDisplay = (
  t: Translate,
  message: DisplayText,
  trace: FailureTrace,
  options: FailureTextOptions = {},
): DisplayText => compactText(failureParts(t, message, trace, { ...options, idApart: options.idApart ?? true }))

/** `failureParts` in one line, for a place that takes only a string. */
export const failureText = (
  t: Translate,
  message: DisplayText,
  trace: FailureTrace,
  options: FailureTextOptions = {},
): string => plainText(failureParts(t, message, trace, options))

function failureSentence(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions): string {
  const id = options.id !== false ? errorIdOf(trace) : undefined
  if (!id) return message || t('error.requestFailed')
  const lead = message ? withoutFinalPeriod(message) : withoutFinalPeriod(t('error.requestFailed'))
  return t('error.withReference', { message: lead, reference: t('error.id', { id }) })
}

function refusedInFront(
  t: Translate,
  trace: FailureTrace,
  options: FailureTextOptions,
): { cause: string; fix: string } {
  if (trace.status === 408) return { cause: t('error.notReceived'), fix: t('error.unreached.fix') }
  if (trace.status === 413) return { cause: t('error.status.413'), fix: t('error.tooLargeInFront.fix') }
  return {
    cause: t(trace.status === 429 ? 'error.status.429' : 'error.refusedInFront'),
    fix: t(options.save ? 'error.refusedInFront.saveFix' : 'error.refusedInFront.fix'),
  }
}

/** Whether a proxy or gateway says that the server behind it is not available. */
export const isAway = (status: number | undefined): boolean => status === 502 || status === 503

function readCause(t: Translate, trace: FailureTrace): { cause: string; fix: string } {
  if (isAway(trace.status)) return { cause: t('error.unavailable'), fix: t('error.unavailable.fix') }
  return { cause: t('error.unreached'), fix: t('error.unreached.fix') }
}

function writeCause(t: Translate, trace: FailureTrace, options: FailureTextOptions): { cause: string; fix: string } {
  const away = isAway(trace.status)
  const cause = `${t(away ? 'error.unavailable' : 'error.unreached')} ${trace.outcome?.message ?? t('error.outcomeUnknown')}`
  if (trace.outcome) return { cause, fix: trace.outcome.fix }
  if (options.save) return { cause, fix: t(away ? 'error.unavailable.saveFix' : 'error.unreached.saveFix') }
  return { cause, fix: t(away ? 'error.unavailableWrite.fix' : 'error.unreachedWrite.fix') }
}

/** The proxy that answered in place of the server, for accounts that may manage the system. */
export function proxyPart(t: Translate, trace: FailureTrace): TechnicalPart | undefined {
  const status = trace.status ?? 0
  return trace.reached === false && status > 0 && seesServerDetail()
    ? { text: t('error.proxyAnswer', { status }) }
    : undefined
}

function unreachedParts(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions): FailureParts {
  const unanswered = lacksAnswer(trace)
  const write = unanswered && (trace.write === true || options.save === true)
  const { cause, fix } = !unanswered
    ? refusedInFront(t, trace, options)
    : write
      ? writeCause(t, trace, options)
      : readCause(t, trace)
  const context = write || message === UNREACHED_MESSAGE ? '' : message
  const said = withDetail(t, context, cause)
  const proxy = proxyPart(t, trace)
  const technical: TechnicalPart[] = proxy ? [proxy] : []
  const id = options.id === false ? undefined : errorIdPart(t, trace)
  if (id && options.idApart) technical.push(id)
  const inline =
    id && !options.idApart
      ? t('error.withReference', { message: said, reference: t('error.id', { id: id.errorId! }) })
      : said
  return { message: inline, fix, ...(technical.length ? { technical } : {}) }
}

const STATUS_KEYS: Readonly<Record<number, CatalogKey>> = {
  401: 'error.status.401',
  403: 'error.status.403',
  404: 'error.status.404',
  413: 'error.status.413',
  415: 'error.status.415',
  429: 'error.status.429',
}

/** The catalog's sentence for an answer of status 401, 403, 404, 413, 415 or 429, with the fix of a 429 apart; undefined for any other. */
export function statusSentence(t: Translate, status: number): DisplayText | undefined {
  if (!Object.hasOwn(STATUS_KEYS, status)) return undefined
  const message = t(STATUS_KEYS[status]!)
  return status === 429 ? { message, fix: t('error.status.429.fix') } : message
}

const BARE_STATUS_PHRASE =
  /^(?:bad request|unauthorized|forbidden|not found|conflict|unprocessable (?:entity|content)|payload too large|unsupported media type|too many requests)\.?$/i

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

/** Whether a request was held back for the account, and with it every other one until that is settled. */
export const isHeldBack = (code: string | undefined): boolean =>
  code !== undefined && Object.hasOwn(PARTIAL_ACCOUNT_KEYS, code)

/** Why a request was held back for the account, without saying what that left unsaved, for a run in which other items went through; undefined for any other failure. */
export function accountPartialText(t: Translate, code: string | undefined): string | undefined {
  const key = code !== undefined && Object.hasOwn(PARTIAL_ACCOUNT_KEYS, code) ? PARTIAL_ACCOUNT_KEYS[code] : undefined
  return key === undefined ? undefined : t(key)
}

/** `answeredMessage` for one item of a run over several, where an account refusal says no more than `accountPartialText`. */
export function itemMessage(
  t: Translate,
  item: Parameters<typeof answeredMessage>[1],
  lead: string,
  names?: AnswerNames,
): DisplayText {
  const partial = accountPartialText(t, item.code)
  return partial === undefined ? answeredMessage(t, item, lead, names) : withDetail(t, lead, partial)
}

/** How a caller names what an answer names by its key. */
export interface AnswerNames {
  /** The label of a field; `undefined` for a field the reader does not have, which makes its problem one without words. */
  field?: (field: string) => string | undefined
  /** The label of a collection. */
  collection?: (name: string) => string
}

/** What `answeredMessage` reads of a failed request. */
export interface Answer {
  message?: string
  status?: number
  code?: string
  reached?: boolean
  step?: string
  details?: ApiErrorDetails
  retryable?: boolean
}

function unworded(t: Translate, lead: string, detail: string): FailureParts {
  const message = lead ? withDetail(t, lead, '') : t('reason.unknownCause')
  if (seesServerDetail())
    return { message, unworded: 'all', ...(detail ? { technical: [{ text: detail, server: true }] } : {}) }
  return { message, fix: t('reason.details.editor'), unworded: 'all' }
}

/**
 * `lead` followed by what the details of a refusal say. Where they say nothing the admin can word, or more than that,
 * the server's `message` is shown as for any answer without words.
 */
export const refusedParts = (t: Translate, lead: string, said: RefusalLines, message: string): DisplayText =>
  refusedDetail(t, lead, said, serverDetail(message))

/** `refusedParts` for text of the server that carries no module prefix, such as a list of places with their messages. */
export function refusedDetail(t: Translate, lead: string, said: RefusalLines, detail: string): DisplayText {
  if (said.lines.length === 0) return unworded(t, lead, detail)
  const worded = withDetail(t, lead, said.lines.join(' '))
  return said.rest ? withServerText(t, worded, detail) : worded
}

/**
 * `said`, the admin's words for part of a failed answer, with `detail`, the text of the server they leave out: apart
 * from the sentence for accounts that may manage the system, whom to ask for everybody else. A text that already
 * gives one of both is returned as it is.
 */
export function withServerText(t: Translate, said: DisplayText, detail: string): DisplayText {
  if (typeof said !== 'string' && said.unworded) return said
  const lines = linesOf(said)
  const parts: FailureParts = {
    message: messageOf(said),
    ...(lines.length ? { lines } : {}),
    ...placesOf(said),
    unworded: 'part',
  }
  const fix = fixOf(said)
  if (seesServerDetail())
    return {
      ...parts,
      ...(fix === undefined ? {} : { fix }),
      technical: [...technicalOf(said), { text: detail, server: true }],
    }
  return {
    ...parts,
    fix: fix ?? t('reason.details.editor'),
    ...(technicalOf(said).length ? { technical: technicalOf(said) } : {}),
  }
}

/** `withServerText` for the whole `message` of an answer, without its module prefix, and the `entries` of it that name what the message does not. */
export const withUnworded = (
  t: Translate,
  said: DisplayText,
  message: string,
  entries: readonly string[] = [],
): DisplayText => withServerText(t, said, [serverDetail(message), ...entries].join('; '))

/** `said` with `detail`, the text of the server: set apart for accounts that may manage the system, whom to ask for everybody else; `said` alone without a detail. */
export function withServerTextForManagers(t: Translate, said: string, detail: string): DisplayText {
  if (!detail) return said
  if (seesServerDetail()) return { message: said, technical: [{ text: detail, server: true }], unworded: 'part' }
  return { message: said, fix: t('reason.details.editor'), unworded: 'part' }
}

function unknownPause(t: Translate, trace: PauseTrace, detail: string): DisplayText | null {
  const reason = trace.details?.reason
  if (
    trace.status !== 503 ||
    trace.reached === false ||
    !reason ||
    isPauseReason(reason) ||
    reason === 'scope-timeout' ||
    isWordedReason(reason)
  )
    return null
  const said = withServerTextForManagers(t, t('pause.unknown'), detail)
  return trace.retryable === true ? withFix(said, t('pause.wait.fix')) : said
}

/** `lead` for an answer the catalog has no words for, whatever its status: the English `message` set apart for accounts that may manage the system, whom to ask for everybody else. */
export function unwordedAnswer(t: Translate, message: string, lead: string): FailureParts {
  return unworded(t, lead, serverDetail(message))
}

const TEXT_LABELS: Readonly<Record<string, CatalogKey>> = {
  alt: 'mediaViewer.alt',
  title: 'mediaViewer.titleLabel',
  description: 'mediaViewer.descriptionLabel',
}

function refusedText(
  t: Translate,
  lead: string,
  { reason, field = '', limit }: ApiErrorDetails = {},
): FailureParts | null {
  const label = reason === 'too-long' && Object.hasOwn(TEXT_LABELS, field) ? TEXT_LABELS[field] : undefined
  return label && limit !== undefined
    ? {
        message: withDetail(t, lead, t('media.textRefused', { field: t(label), max: limit })),
        fix: t('media.textRefused.fix'),
      }
    : null
}

function blockedRemoval(
  t: Translate,
  lead: string,
  details: ApiErrorDetails | undefined,
  collection: (name: string) => string,
): FailureParts | null {
  const children = (details?.children?.length ?? 0) > 0
  const mounted = details?.mounted ?? []
  if (mounted.length === 0)
    return children
      ? { message: withDetail(t, lead, t('error.removalBlockedChild')), fix: t('reason.site.child.fix') }
      : null
  const names = mounted.map((name) => t('list.outcomeName', { name: collection(name) })).join(', ')
  const one = mounted.length === 1
  if (!children)
    return {
      message: withDetail(
        t,
        lead,
        t(one ? 'error.removalBlockedMount_one' : 'error.removalBlockedMount_other', { names }),
      ),
      fix: t('reason.site.mount.fix'),
    }
  return {
    message: withDetail(t, lead, t(one ? 'error.removalBlockedBoth_one' : 'error.removalBlockedBoth_other', { names })),
    fix: t('error.removalBlockedBoth.fix'),
  }
}

/**
 * `lead`, the translated text that names what failed, followed by what the admin can say about the failure: the
 * languages that cannot go live, the catalog's wording of a `details.reason` it knows, the number of records that refer
 * to the target of a 409, or the catalog's sentence for a status of 401, 403, 404, 413, 415 or 429. An answer of
 * `isUnexpectedServerError` reads as `lead` and the one cause of `unexpectedServerError`, with its fix apart for an
 * account that may not manage the system. `lead` alone when the answer carries no message, when it is any other 5xx
 * or a bare status phrase, or when no server answered the request. The
 * English message of any other answer, or of an error of the page itself, is for accounts that may manage the system,
 * as a technical segment apart from the sentence; anybody else is told whom to ask. A refusal whose details name
 * fields reads as sentences built from those details, each field led by `names.field`, never as its message; only the
 * admin's own refusal for the account keeps its message in the sentence.
 */
export function answeredMessage(t: Translate, err: Answer, lead: string, names: AnswerNames = {}): DisplayText {
  if (isVersionHidden(err)) return versionHiddenText(t, lead)
  if (err.reached === false) return withDetail(t, lead, '')
  const reason = err.details?.reason
  const pause = pauseOf(err)
  if (pause) {
    const said = pauseText(t, pause)
    return { ...said, message: withDetail(t, lead, said.message) }
  }
  if (reason === 'blocked' && err.details?.code !== undefined) {
    const block = {
      code: err.details.code,
      ...(err.details.details === undefined ? {} : { details: err.details.details }),
    }
    return withFix(withDetail(t, lead, blockText(block, t)), blockFix(block, t))
  }
  const key = reason !== undefined && Object.hasOwn(REASON_KEYS, reason) ? REASON_KEYS[reason] : undefined
  if (key) return withDetail(t, lead, t(key))
  const language = languageRefusal(t, err.details)
  if (language) return { message: withDetail(t, lead, language.message), fix: language.fix }
  const text = refusedText(t, lead, err.details)
  if (text) return text
  const worded = reasonText(t, err)
  if (worded) return withDetail(t, lead, worded.message)
  const unknown = unknownPause(t, err, serverDetail(err.message ?? ''))
  if (unknown) return withMessage(unknown, (message) => withDetail(t, lead, message))
  const status = err.status ?? 0
  if (status === 409) {
    const blocked = blockedRemoval(t, lead, err.details, names.collection ?? humanizeFieldName)
    if (blocked) return blocked
    const referrers = uniqueReferrers(referrersOf(err.details))
    if (referrers > 0)
      return withDetail(
        t,
        lead,
        t(referrers === 1 ? 'error.referenced_one' : 'error.referenced_other', { n: referrers }),
      )
  }
  const sentence = statusSentence(t, status)
  if (sentence !== undefined) return withMessage(sentence, (message) => withDetail(t, lead, message))
  if (status >= 500) {
    if (err.retryable === true && !err.details?.reason) return retryableMessage(t, err.details, lead)
    if (!isUnexpectedServerError(err)) return withDetail(t, lead, '')
    const block = unexpectedServerError(t)
    const message = withDetail(t, lead, block.message)
    return block.fix === undefined ? message : { message, fix: block.fix }
  }
  const detail = serverDetail(err.message ?? '')
  if (!detail || BARE_STATUS_PHRASE.test(detail))
    return isAnsweredRefusal(err) ? { message: withDetail(t, lead, ''), unworded: 'all' } : withDetail(t, lead, '')
  if (err.code !== undefined && Object.hasOwn(PARTIAL_ACCOUNT_KEYS, err.code)) return withDetail(t, lead, detail)
  return refusedParts(t, lead, refusalLines(t, err.details, { label: names.field, step: err.step }), err.message ?? '')
}

/**
 * `lead` as a sentence of its own, followed by the sentence `detail` as given, without `serverDetail`'s prefix removal.
 * A closing colon of the lead turns into a period, a question mark stays; `lead` alone without a detail.
 */
export function withDetail(t: Translate, lead: string, detail: string): string {
  if (!detail) return lead.replace(/:$/, '.')
  if (/[?!…]$/.test(lead)) return `${lead} ${detail}`
  return lead ? t('error.detail', { lead: lead.replace(/[.:]$/, ''), detail }) : detail
}

/**
 * The text an inline error display shows for anything a request threw: `lead` and the message of the answer as
 * `answeredMessage` joins them, with the error id and any other technical segment kept apart.
 */
export function apiErrorDisplay(t: Translate, e: unknown, lead: string, outcome?: OutcomeWords): DisplayText {
  const err = toApiError(e)
  return failureDisplay(t, answeredMessage(t, err, lead), outcome ? { ...err, outcome } : err)
}

/**
 * The message of a failure kestrel marks as worth retrying: the wait the answer names, or the request to try again.
 * An atomic group that ran out of time (`details.reason` `scope-timeout`) reads as its own sentence instead, since a
 * second attempt would run just as long. A request refused because the server held too many bodies (`body-budget`)
 * reads as `lead`, the text that names what failed, with that cause, and the fix apart.
 */
export const retryableMessage = (t: Translate, details?: ApiErrorDetails, lead = ''): DisplayText => {
  if (details?.reason === 'scope-timeout') return t('error.reason.scopeTimeout')
  const pause = pauseOf({ status: 503, details })
  if (pause) {
    const said = pauseText(t, pause)
    return { ...said, message: withDetail(t, lead, said.message) }
  }
  const busy = details?.reason === 'body-budget' ? reasonText(t, { details }) : null
  if (busy) return { ...busy, message: withDetail(t, lead, busy.message) }
  const seconds = details?.retryAfterSeconds
  const fix =
    typeof seconds === 'number' && seconds > 0 ? t('editor.retryableIn', { seconds }) : t('editor.retryable.fix')
  return { message: withDetail(t, lead, t('editor.retryable')), fix }
}
