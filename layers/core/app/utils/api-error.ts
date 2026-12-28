import { H3Error } from 'h3'
import type { ApiErrorBody, ApiErrorDetails } from '../types/api'
import { headerOf, REQUEST_ID_HEADER, requestIdOfFetchError } from './request-id'

/** Where a failed request can be found again: the id it was sent with, and whether a server behind the proxy answered it. */
export interface ApiErrorTrace {
  /** The `x-request-id` the request was sent with; kestrel and a proxy that records it log the request under it. */
  requestId?: string
  /** False when no answer came from kestrel or the host server: no answer at all, or a page a proxy wrote in its place. */
  reached?: boolean
  /** True for a request that changes something on the server, going by its method. */
  write?: boolean
}

/**
 * A failed API request. It is an `H3Error`, so that Nuxt takes its status for one raised on purpose: a server build
 * replaces every other error of `useAsyncData()` with a plain 500.
 */
export class ApiError extends H3Error {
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
    this.statusCode = status >= 400 && status <= 599 ? status : 500
    this.requestId = trace.requestId
    this.reached = trace.reached ?? true
    this.write = trace.write ?? false
  }

  /** The `x-request-id` the request was sent with, when known. */
  readonly requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  readonly reached: boolean
  /** True for a request that changes something on the server. */
  readonly write: boolean
}

interface FetchErrorLike {
  status?: number
  statusCode?: number
  data?: Partial<ApiErrorBody> | string
  message?: string
  options?: unknown
  response?: unknown
  name?: string
  cause?: unknown
}

export const UNREACHED_MESSAGE = 'Request failed'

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
  options: { headers: Headers; method?: string; responseType?: string }
  response?: { ok: boolean; status: number; redirected: boolean; headers: Headers; _data?: unknown }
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
  throw new ApiError(response.status, UNREACHED_MESSAGE, 'HTTP', false, undefined, undefined, undefined, {
    requestId,
    reached: false,
    write: writes(options),
  })
}

/** A `$fetch` `onResponseError` step: reads the JSON of a refusal whose request asked for a file, so that `toApiError` finds its code and its details. */
export async function readRefusal({ response }: Pick<AnswerContext, 'response'>): Promise<void> {
  if (!isBlob(response?._data) || !/\bjson\b/i.test(response.headers.get('content-type') ?? '')) return
  const text = await response._data.text()
  try {
    response._data = JSON.parse(text)
  } catch {
    return
  }
}

const isBlob = (data: unknown): data is Blob => Object.prototype.toString.call(data) === '[object Blob]'

function writes(options: unknown): boolean {
  const method =
    typeof options === 'object' && options !== null && 'method' in options && typeof options.method === 'string'
      ? options.method.toUpperCase()
      : 'GET'
  return method !== 'GET' && method !== 'HEAD'
}

function timedOut(err: FetchErrorLike): boolean {
  if (err.response !== undefined) return false
  const cause = typeof err.cause === 'object' && err.cause !== null && 'name' in err.cause ? err.cause.name : undefined
  return err.name === 'TimeoutError' || cause === 'TimeoutError'
}

/** The `ApiError` for anything a request threw; `trace` overrides the id and the reach the error itself shows, and `write: false` also the write mark of an `ApiError`, for a request that may be repeated. */
export function toApiError(e: unknown, trace: ApiErrorTrace = {}): ApiError {
  if (e instanceof ApiError) {
    if (trace.write !== false || !e.write) return e
    return new ApiError(e.status, e.message, e.code, e.retryable, e.runId, e.step, e.details, {
      requestId: e.requestId,
      reached: e.reached,
      write: false,
    })
  }
  const err = (e ?? {}) as FetchErrorLike
  const status = err.status ?? err.statusCode ?? 0
  const body = typeof err.data === 'object' && err.data ? err.data : undefined
  const reached = trace.reached ?? reachedServer(err, body)
  const message = reached ? answerMessage(err, body) : UNREACHED_MESSAGE
  const code = typeof body?.code === 'string' ? body.code : timedOut(err) ? 'TIMEOUT' : 'INTERNAL'
  const retryable = typeof body?.retryable === 'boolean' ? body.retryable : false
  const requestId = trace.requestId ?? requestIdOfFetchError(e)
  return new ApiError(status, message, code, retryable, body?.runId, body?.step, body?.details, {
    requestId,
    reached,
    write: trace.write ?? writes(err.options),
  })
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
export const apiErrorWrite = (e: unknown): boolean => toApiError(e).write
