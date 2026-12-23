import { isNavigationFailure } from 'vue-router'
import { MOUNT_PATH } from '#kestrel-core/mount-path'
import { boundaryCast } from '#kestrel/cast'
import type { ApiClient, ApiRequestOptions } from '../actions/types'
import type { ApiRoute } from '../utils/capabilities'
import { makeReauthInterceptor } from '../utils/reauth'
import { setRequestId } from '#kestrel-core/app/utils/request-id'
import { refuseAnswerFromFront, toApiError } from '#kestrel-core/app/utils/api-error'
import { retryAfterReauth, useReauth } from './useReauth'
import { hasUnsavedChanges } from './useUnsavedGuard'
import { idleMinutesReached, useIdleLimit } from './useIdleLimit'
import { isLeavingForAccount } from '../utils/account-state'
import { noteAdminWrite } from '../utils/record-lists'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** The header that marks a request as no activity for the server's idle limit. */
export const BACKGROUND_HEADER = 'x-kestrel-background'

export function useAdminApi(): ApiClient {
  const router = useRouter()
  const idleLimit = useIdleLimit()
  const onResponseError = makeReauthInterceptor({
    currentPath: () => router.currentRoute.value.fullPath,
    reset: () => useAuth().reset(),
    navigate: async (to) => {
      const outcome = await navigateTo(to)
      return outcome !== false && !isNavigationFailure(outcome)
    },
    refreshSchema: () => { void useSchema().refresh() },
    hasUnsavedChanges,
    idleMinutes: () => idleMinutesReached(idleLimit.value, Date.now()),
  })
  const base = { baseURL: MOUNT_PATH, retry: 0, credentials: 'same-origin', onRequest: setRequestId, onResponse: refuseAnswerFromFront } as const
  const client = $fetch.create({ ...base, onResponseError })
  const unloading = $fetch.create(base)
  const reauth = useReauth()
  const once = async <T>(route: ApiRoute, { background, keepalive, ...options }: ApiRequestOptions): Promise<T> => {
    if (route.method !== 'GET' && isLeavingForAccount()) return new Promise<T>(() => {})
    try {
      const send = keepalive === true ? unloading : client
      const answer = boundaryCast<T>(await send(route.path, {
        ...options,
        method: route.method,
        ...(keepalive === true ? { keepalive: true } : {}),
        ...(background === true ? { headers: { [BACKGROUND_HEADER]: '1' } } : {}),
      }), 'json')
      if (route.method !== 'GET' && background !== true) noteAdminWrite()
      return answer
    } catch (e) {
      throw toApiError(e)
    }
  }
  return <T>(route: ApiRoute, options: ApiRequestOptions = {}): Promise<T> => (options.keepalive === true ? once<T>(route, options) : retryAfterReauth(() => once<T>(route, options), reauth.request))
}
