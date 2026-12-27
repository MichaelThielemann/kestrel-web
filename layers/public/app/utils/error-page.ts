export interface SiteErrorLike {
  statusCode?: number
  statusMessage?: string
  message?: string
  data?: unknown
}

export type ErrorHeadingKey = 'notFound' | 'forbidden' | 'unavailable' | 'error'

export function errorHeadingKey(statusCode: number | undefined): ErrorHeadingKey {
  if (statusCode === 404) return 'notFound'
  if (statusCode === 403) return 'forbidden'
  if (statusCode !== undefined && statusCode >= 500) return 'unavailable'
  return 'error'
}

/** Server-side detail of an error; only ever returned while `dev` is true so visitors never see it. */
export function errorDiagnostic(error: SiteErrorLike, dev: boolean): string {
  if (!dev) return ''
  return [error.statusCode, error.statusMessage, error.message]
    .filter((part) => part !== undefined && part !== '')
    .join(' · ')
}

export function isServerFailure(statusCode: number | undefined): boolean {
  return statusCode !== undefined && statusCode >= 500
}

/** The id of the request that failed, kept in the error's `data` for a support request; `null` when there is none. */
export function errorReference(error: SiteErrorLike): string | null {
  const data = error.data
  if (typeof data !== 'object' || data === null || !('requestId' in data)) return null
  const id = data.requestId
  return typeof id === 'string' && /^[\w-]{1,64}$/.test(id) ? id : null
}
