export interface SiteErrorLike {
  statusCode?: number
  statusMessage?: string
  message?: string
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
  return [error.statusCode, error.statusMessage, error.message].filter((part) => part !== undefined && part !== '').join(' · ')
}
