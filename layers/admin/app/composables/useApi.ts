import type { ApiErrorBody, ApiErrorDetails, ReferenceTo } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { MOUNT_PATH } from '#kestrel-core/mount-path'
import { isStaticDelivery } from '#kestrel-core/app/utils/static-delivery'
import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'
import { referrersOf } from '../utils/references'
import { headerOf, REQUEST_ID_HEADER, requestIdOfFetchError, setRequestId } from '../utils/request-id'
import { hasUnsavedChanges } from './useUnsavedGuard'

/** Where a failed request can be found again: the id it was sent with, and whether a server behind the proxy answered it. */
export interface ApiErrorTrace {
  /** The `x-request-id` the request was sent with; kestrel and a proxy that records it log the request under it. */
  requestId?: string
  /** False when no answer came from kestrel or the host server: no answer at all, or a page a proxy wrote in its place. */
  reached?: boolean
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string = 'INTERNAL',
    public readonly retryable: boolean = false,
    public readonly runId?: string,
    public readonly step?: string,
    public readonly details?: ApiErrorDetails,
    trace: ApiErrorTrace = {},
  ) {
    super(message)
    this.name = 'ApiError'
    this.requestId = trace.requestId
    this.reached = trace.reached ?? true
  }

  /** The `x-request-id` the request was sent with, when known. */
  readonly requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  readonly reached: boolean
}

interface FetchErrorLike { status?: number; statusCode?: number; data?: Partial<ApiErrorBody> | string; message?: string; options?: unknown; response?: unknown }

const UNREACHED_MESSAGE = 'Request failed'

function isErrorBodyOfServer(body: unknown): boolean {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return false
  const error = 'error' in body ? body.error : undefined
  const kestrelShape = typeof error === 'string' && 'code' in body && typeof body.code === 'string'
  if (kestrelShape) return true
  if (!('statusCode' in body) || typeof body.statusCode !== 'number') return false
  const bareH3Shape = error === undefined && 'statusMessage' in body && typeof body.statusMessage === 'string'
  return error === true || bareH3Shape
}

/**
 * Whether an error answer came from kestrel or the host server rather than from something in front of them: it
 * carries the `x-kestrel-run-id` header, or its body has the shape of a kestrel error (string `error` and `code`)
 * or of a Nitro or h3 error (number `statusCode` with `error: true`, or with a string `statusMessage` and no `error`).
 * The JSON errors of gateways, such as `{ statusCode, message }` or `{ statusCode, message, error: 'Bad Gateway' }`,
 * do not count.
 */
export function answeredByServer(body: unknown, runId: string | null | undefined): boolean {
  return (runId !== undefined && runId !== null) || isErrorBodyOfServer(body)
}

function reachedServer(err: FetchErrorLike, body: object | undefined): boolean {
  if (err.options === undefined && err.response === undefined) return true
  return err.response !== undefined && answeredByServer(body, headerOf(err.response, 'x-kestrel-run-id'))
}

function answerMessage(err: FetchErrorLike, body: Partial<ApiErrorBody> | undefined): string {
  if (typeof body?.error === 'string') return body.error
  if (typeof err.data === 'string') return err.data
  if (body !== undefined || err.response !== undefined) return ''
  return err.message ?? UNREACHED_MESSAGE
}

/** What `refuseAnswerFromFront` reads of a `$fetch` request and its answer. */
export interface AnswerContext {
  options: { headers: Headers, responseType?: string }
  response?: { ok: boolean, status: number, redirected: boolean, headers: Headers, _data?: unknown }
}

/**
 * A `$fetch` `onResponse` interceptor: rejects a 2xx answer written in front of kestrel and the host server, such
 * as the sign-in or block page of an auth proxy, as an `ApiError` that did not reach the server, with the id the
 * request was sent with. Such an answer is not JSON, or it arrived after a redirect. A request that asks for
 * another `responseType` is left alone.
 */
export function refuseAnswerFromFront(context: AnswerContext): void {
  const { response, options } = context
  if (!response?.ok || options.responseType !== undefined) return
  const json = /\bjson\b/i.test(response.headers.get('content-type') ?? '')
  const page = !json && response._data !== undefined && response._data !== null && response._data !== ''
  if (!response.redirected && !page) return
  const requestId = options.headers.get(REQUEST_ID_HEADER) ?? undefined
  throw new ApiError(response.status, UNREACHED_MESSAGE, 'HTTP', false, undefined, undefined, undefined, { requestId, reached: false })
}

/** The `ApiError` for anything a request threw; `trace` overrides the id and the reach the error itself shows. */
export function toApiError(e: unknown, trace: ApiErrorTrace = {}): ApiError {
  if (e instanceof ApiError) return e
  const err = (e ?? {}) as FetchErrorLike
  const status = err.status ?? err.statusCode ?? 0
  const body = typeof err.data === 'object' && err.data ? err.data : undefined
  const reached = trace.reached ?? reachedServer(err, body)
  const message = reached ? answerMessage(err, body) : UNREACHED_MESSAGE
  const code = typeof body?.code === 'string' ? body.code : 'INTERNAL'
  const retryable = typeof body?.retryable === 'boolean' ? body.retryable : false
  const requestId = trace.requestId ?? requestIdOfFetchError(e)
  return new ApiError(status, message, code, retryable, body?.runId, body?.step, body?.details, { requestId, reached })
}

export const apiErrorMessage = (e: unknown): string => toApiError(e).message
export const apiErrorStatus = (e: unknown): number => toApiError(e).status
export const apiErrorCode = (e: unknown): string => toApiError(e).code
export const apiErrorRetryable = (e: unknown): boolean => toApiError(e).retryable
export const apiErrorRunId = (e: unknown): string | undefined => toApiError(e).runId
export const apiErrorStep = (e: unknown): string | undefined => toApiError(e).step
export const apiErrorDetails = (e: unknown): ApiErrorDetails | undefined => toApiError(e).details
export const apiErrorRequestId = (e: unknown): string | undefined => toApiError(e).requestId
export const apiErrorReached = (e: unknown): boolean => toApiError(e).reached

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

function failureReference(t: Translate, trace: FailureTrace, showId: boolean): string {
  const id = showId ? (trace.requestId ?? trace.runId) : undefined
  const parts: string[] = []
  if (trace.reached === false && (trace.status ?? 0) === 0 && !(id && answerTimedOut(trace))) parts.push(t('error.noAnswer'))
  if (id) parts.push(t('error.id', { id }))
  if (parts.length === 0 && trace.reached === false) parts.push(t('error.noAnswer'))
  return parts.join(' · ')
}

const withoutFinalPeriod = (message: string): string => message.replace(/\.$/, '')

/** What `failureText` leaves out or adds. */
export interface FailureTextOptions {
  /** False when the error id is shown elsewhere, such as by a copy button next to the text. */
  id?: boolean
}

/**
 * A failure message for an editor. An answered 4xx refusal reads as its message alone, with a generic sentence when
 * there is none; the HTTP status never appears. Any other failure is followed by the error id of its request, the
 * support reference of an unexpected error. When no server answered the request, the message is followed by the
 * note that the request did not reach the server or was refused in front of it, after a timeout or a 504 that the
 * server may still have processed it, and after a 408 that its body did not arrive in time. A request kestrel
 * refused because the session expired reads, without the message or the error id, as the request to sign in again
 * in another tab while unsaved changes keep the view open, and only as the expired session once the admin client
 * has left the view for the sign-in page.
 */
export function failureText(t: Translate, message: string, trace: FailureTrace, options: FailureTextOptions = {}): string {
  if (trace.code === 'UNAUTHENTICATED' && trace.reached !== false) return t(hasUnsavedChanges() ? 'error.sessionExpired' : 'error.sessionExpiredShort')
  if (isAnsweredRefusal(trace)) return message || t('error.refused')
  const reference = failureReference(t, trace, options.id !== false)
  if (trace.reached === false) {
    const hint = t(hintKey(trace), { reference })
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

const BARE_STATUS_PHRASE = /^(?:bad request|unauthorized|forbidden|not found|conflict|unprocessable (?:entity|content)|payload too large|unsupported media type|too many requests)\.?$/i

const uniqueReferrers = (refs: readonly ReferenceTo[]): number => new Set(refs.map((r) => `${r.type}/${r.id}`)).size

const REASON_KEYS: Readonly<Record<string, CatalogKey>> = {
  'scope-timeout': 'error.reason.scopeTimeout',
}

const MODULE_PREFIX = /^[a-z][\w-]*(?:\/[\w-]+)?:\s+/

/** A message of a kestrel answer as the admin shows it: without the `module:` or `scope/module:` prefix in front. */
export function serverDetail(message: string): string {
  return message.replace(MODULE_PREFIX, '').trim()
}

/**
 * `lead`, the translated text that names what failed, followed by the message of the answer as `serverDetail`
 * shows it, or by the catalog's wording of a `details.reason` it knows; `lead` alone when the answer carries no
 * message, when the answer is a 5xx or a bare status phrase, or when no server answered the request. A 409 that names the records referring to the target reads as the number of those records. An answer with a
 * status of 401, 403, 404, 413, 415 or 429 and no known reason reads as the catalog's sentence for that status
 * in place of the English text of the server.
 */
export function answeredMessage(t: Translate, err: { message?: string, status?: number, reached?: boolean, details?: ApiErrorDetails }, lead: string): string {
  if (err.reached === false) return withDetail(t, lead, '')
  const reason = err.details?.reason
  const key = reason !== undefined && Object.hasOwn(REASON_KEYS, reason) ? REASON_KEYS[reason] : undefined
  if (key) return withDetail(t, lead, t(key))
  const status = err.status ?? 0
  if (status === 409) {
    const referrers = uniqueReferrers(referrersOf(err.details))
    if (referrers > 0) return withDetail(t, lead, t(referrers === 1 ? 'error.referenced_one' : 'error.referenced_other', { n: referrers }))
  }
  if (Object.hasOwn(STATUS_KEYS, status)) return withDetail(t, lead, t(STATUS_KEYS[status]!))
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

export const retryableMessage = (t: Translate, details?: ApiErrorDetails): string => {
  const seconds = details?.retryAfterSeconds
  return typeof seconds === 'number' && seconds > 0 ? t('editor.retryableIn', { seconds }) : t('editor.retryable')
}

const STATIC_SITE_READS = new Set(['GET', 'HEAD'])
const warnedStaticReads = new Set<string>()

function refusedOnStaticSite(method: string, path: string): ApiError {
  const request = `${method} ${MOUNT_PATH}${path}`
  const message = `${request} is not available on the static site; a page's data comes from its HTML`
  if (!warnedStaticReads.has(request)) {
    warnedStaticReads.add(request)
    console.warn(message)
  }
  return new ApiError(404, message, 'STATIC_DELIVERY')
}

export function useApi() {
  const client = $fetch.create({ baseURL: MOUNT_PATH, retry: 0, credentials: 'same-origin', onRequest: setRequestId, onResponse: refuseAnswerFromFront })
  return async <T>(path: string, options: Parameters<typeof client>[1] = {}): Promise<T> => {
    const method = (options.method ?? 'GET').toUpperCase()
    if (STATIC_SITE_READS.has(method) && isStaticDelivery()) throw refusedOnStaticSite(method, path)
    try {
      return boundaryCast<T>(await client(path, options), 'json')
    } catch (e) {
      throw toApiError(e)
    }
  }
}
