import { MOUNT_PATH } from '#kestrel-core/mount-path'
import { ADMIN_BOOTSTRAP_ROUTES, LAYER_ROUTES } from '#kestrel-core/fixed-routes'
import { safeRedirect } from './safe-redirect'
import { useApi } from '#kestrel-core/app/composables/useApi'
import type { Identity } from '#kestrel-admin/types/api'

const BOOTSTRAP_PATHS = new Set([
  `${MOUNT_PATH}${ADMIN_BOOTSTRAP_ROUTES.login.path}`,
  `${MOUNT_PATH}${ADMIN_BOOTSTRAP_ROUTES.logout.path}`,
])
const SCHEMA_PATH = `${MOUNT_PATH}${LAYER_ROUTES.schema.path}`

function apiPath(url: string): string {
  try {
    return new URL(url, 'http://localhost').pathname
  } catch {
    return url
  }
}

/** Asks the server who is signed in without touching the session state of the page. */
export function useSessionProbe() {
  const api = useApi()
  return {
    me: (headers: Record<string, string>) =>
      api<Identity>(ADMIN_BOOTSTRAP_ROUTES.me.path, { method: ADMIN_BOOTSTRAP_ROUTES.me.method, headers }),
  }
}

/** The sign-in page URL after a 401, which sends the person back to `currentPath`; `idleMinutes` adds the note that the idle limit ended the session. */
export function reauthTarget(input: {
  status: number
  url: string
  currentPath: string
  idleMinutes?: number
}): string | null {
  if (input.status !== 401) return null
  const path = apiPath(input.url)
  if (!path.startsWith(`${MOUNT_PATH}/`) || BOOTSTRAP_PATHS.has(path)) return null

  const back = safeRedirect(input.currentPath)
  if (!back) return null
  const idle = input.idleMinutes === undefined ? '' : `&idle=${String(input.idleMinutes)}`
  return `/admin/login?redirect=${encodeURIComponent(back)}${idle}`
}

/** A 403 from any kestrel route but the schema route itself means the caller's access changed under them; the schema is stale. */
export function schemaStaleAfter(input: { status: number; url: string }): boolean {
  if (input.status !== 403) return false
  const path = apiPath(input.url)
  return path.startsWith(`${MOUNT_PATH}/`) && path !== SCHEMA_PATH
}

export interface ReauthContext {
  request?: string | { url?: string } | URL
  response?: { status?: number }
}

/**
 * Builds the `onResponseError` hook of the admin client. A 403 refetches the schema in the background. A 401
 * navigates to login and resets the session once that navigation went through: `navigate` answering `false`
 * means it was cancelled, and anything else counts as done. While `hasUnsavedChanges` answers true, a 401
 * neither navigates nor resets, so an editor keeps its input.
 */
export function makeReauthInterceptor(deps: {
  currentPath: () => string
  reset: () => void
  navigate: (to: string) => Promise<unknown>
  refreshSchema: () => void
  hasUnsavedChanges?: () => boolean
  /** The idle limit in minutes when it has run out, which the sign-in page then names. */
  idleMinutes?: () => number | undefined
}) {
  return async (ctx: ReauthContext): Promise<void> => {
    const status = ctx.response?.status ?? 0
    const url = requestUrl(ctx.request)

    if (schemaStaleAfter({ status, url })) deps.refreshSchema()

    const idleMinutes = deps.idleMinutes?.()
    const target = reauthTarget({
      status,
      url,
      currentPath: deps.currentPath(),
      ...(idleMinutes === undefined ? {} : { idleMinutes }),
    })
    if (!target || deps.hasUnsavedChanges?.() === true) return
    if ((await deps.navigate(target)) === false) return
    deps.reset()
  }
}

function requestUrl(request: ReauthContext['request']): string {
  if (typeof request === 'string') return request
  if (request instanceof URL) return request.href
  if (request && typeof request === 'object' && typeof request.url === 'string') return request.url
  return ''
}
