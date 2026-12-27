import { boundaryCast } from '#kestrel/cast'
import { UploadTransportError } from '../utils/upload-transport-error'
import { BUSY_RETRIES, busyWaitMs, isServerBusy, type BusyRetry } from '../utils/busy-retry'
import { useAccountGuard } from './useAccountGuard'
import type { ApiRoute } from '../utils/capabilities'
import { apiUrl } from '../utils/capabilities'
import { newRequestId, REQUEST_ID_HEADER } from '#kestrel-core/app/utils/request-id'
import type { ApiError } from '#kestrel-core/app/utils/api-error'
import { answeredByServer, apiErrorRequestId, toApiError } from '#kestrel-core/app/utils/api-error'

export interface UploadProgress {
  loaded: number
  total: number
  percent: number
}

export type UploadProgressCallback = (progress: UploadProgress) => void

export interface UploadRequestOptions {
  /** Called while the request body is being sent. */
  onProgress?: UploadProgressCallback
  /** Aborting the signal aborts the request; the promise then rejects with the code `ABORTED`. */
  signal?: AbortSignal
  /** Called when the server had no room for the body: before the wait for each repeat, and again when that repeat is sent. */
  onBusy?: (retry: BusyRetry) => void
  /** Whether the upload was cancelled while the server had its whole body: a refusal then ends it with the code `ABORTED` instead of a repeat. */
  cancelled?: () => boolean
  /** Asked after the wait and before a refused body is sent again, with the refusal; when it rejects, the upload fails with that error and is not repeated. */
  beforeRepeat?: (refusal: unknown) => Promise<void>
  /** Milliseconds before the request gives up with the code `TIMEOUT`; no limit when unset. */
  timeoutMs?: number
}

/** Sends an upload. A body the server has no room for is sent again by itself, up to `BUSY_RETRIES` times; every other failure rejects at once. */
export type UploadTransport = <T>(route: ApiRoute, body: FormData, options?: UploadRequestOptions) => Promise<T>

function transportError(status: number, message: string, code: string, requestId: string): UploadTransportError {
  return new UploadTransportError(status, message, code, false, undefined, undefined, undefined, { requestId })
}

const UPSTREAM_CODES: Record<number, string> = {
  408: 'TIMEOUT',
  413: 'PAYLOAD_TOO_LARGE',
  502: 'UNAVAILABLE',
  503: 'UNAVAILABLE',
  504: 'TIMEOUT',
}

function parseJsonBody(text: string): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function isJsonObject(data: unknown): data is object {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
}

function redirectedAway(xhr: XMLHttpRequest, requested: string): boolean {
  if (!xhr.responseURL || !import.meta.client) return false
  return new URL(xhr.responseURL).href !== new URL(requested, window.location.href).href
}

function errorAnswer(xhr: XMLHttpRequest, data: unknown, requestId: string): ApiError {
  if (answeredByServer(data, xhr.getResponseHeader('x-kestrel-run-id')))
    return toApiError({ status: xhr.status, data, message: '' }, { requestId, reached: true })
  return transportError(
    xhr.status,
    xhr.statusText || `HTTP ${xhr.status}`,
    UPSTREAM_CODES[xhr.status] ?? 'HTTP',
    requestId,
  )
}

function pause(ms: number, signal: AbortSignal | undefined, requestId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(transportError(0, 'Upload aborted', 'ABORTED', requestId))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)
    if (signal?.aborted) stop()
    else signal?.addEventListener('abort', stop, { once: true })
  })
}

export function useUploadTransport(): UploadTransport {
  const guard = useAccountGuard()
  return async function uploadRequest<T>(
    route: ApiRoute,
    body: FormData,
    options: UploadRequestOptions = {},
  ): Promise<T> {
    const asAccount = guard.forAccount()
    for (let attempt = 1; ; attempt++) {
      const check = guard.check()
      if (check !== null) await check
      try {
        return await asAccount((account) => send<T>(route, body, options, account))
      } catch (e) {
        if (attempt > BUSY_RETRIES || !isServerBusy(e)) throw e
        if (options.cancelled?.()) throw transportError(0, 'Upload cancelled', 'ABORTED', apiErrorRequestId(e) ?? '')
        options.onBusy?.({ attempt, attempts: BUSY_RETRIES, waiting: true })
        await pause(busyWaitMs(e), options.signal, apiErrorRequestId(e) ?? '')
        await options.beforeRepeat?.(e)
        options.onBusy?.({ attempt, attempts: BUSY_RETRIES, waiting: false })
      }
    }
  }

  function send<T>(
    route: ApiRoute,
    body: FormData,
    options: UploadRequestOptions,
    account: Record<string, string>,
  ): Promise<T> {
    const { onProgress, signal, timeoutMs } = options
    const requestId = newRequestId()
    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) {
        reject(transportError(0, 'Upload aborted', 'ABORTED', requestId))
        return
      }
      const xhr = new XMLHttpRequest()
      let settled = false
      const onSignal = () => xhr.abort()
      const settle = (outcome: () => void) => {
        if (settled) return
        settled = true
        signal?.removeEventListener('abort', onSignal)
        outcome()
      }
      const url = apiUrl(route)
      xhr.open(route.method, url)
      xhr.setRequestHeader(REQUEST_ID_HEADER, requestId)
      for (const [name, value] of Object.entries(account)) xhr.setRequestHeader(name, value)
      if (timeoutMs) xhr.timeout = timeoutMs
      xhr.upload.onprogress = (event) => {
        if (!onProgress || settled) return
        const total = event.lengthComputable ? event.total : 0
        const percent = total > 0 ? Math.round((event.loaded / total) * 100) : 0
        onProgress({ loaded: event.loaded, total, percent })
      }
      xhr.onload = () =>
        settle(() => {
          const data = parseJsonBody(xhr.responseText)
          const success = xhr.status >= 200 && xhr.status < 300
          if (success && isJsonObject(data) && !redirectedAway(xhr, url)) resolve(boundaryCast<T>(data, 'json'))
          else if (success)
            reject(transportError(xhr.status, xhr.statusText || `HTTP ${xhr.status}`, 'HTTP', requestId))
          else reject(errorAnswer(xhr, data, requestId))
        })
      xhr.onerror = () => settle(() => reject(transportError(0, 'Network error', 'NETWORK', requestId)))
      xhr.onabort = () => settle(() => reject(transportError(0, 'Upload aborted', 'ABORTED', requestId)))
      xhr.ontimeout = () => settle(() => reject(transportError(0, 'Upload timed out', 'TIMEOUT', requestId)))
      signal?.addEventListener('abort', onSignal, { once: true })
      xhr.send(body)
    })
  }
}
