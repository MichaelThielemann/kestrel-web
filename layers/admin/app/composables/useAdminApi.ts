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
import { noteAdminWrite } from '../utils/record-lists'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** The header that marks a request as no activity for the server's idle limit. */
export const BACKGROUND_HEADER = 'x-kestrel-background'

export function useAdminApi(): ApiClient {
  const router = useRouter()
  const onResponseError = makeReauthInterceptor({
    currentPath: () => router.currentRoute.value.fullPath,
    reset: () => useAuth().reset(),
    navigate: async (to) => {
      const outcome = await navigateTo(to)
      return outcome !== false && !isNavigationFailure(outcome)
    },
    refreshSchema: () => { void useSchema().refresh() },
    hasUnsavedChanges,
  })
  const client = $fetch.create({
    baseURL: MOUNT_PATH,
    retry: 0,
    credentials: 'same-origin',
    onRequest: setRequestId,
    onResponse: refuseAnswerFromFront,
    onResponseError,
  })
  const reauth = useReauth()
  const once = async <T>(route: ApiRoute, { background, ...options }: ApiRequestOptions): Promise<T> => {
    try {
      const answer = boundaryCast<T>(await client(route.path, { ...options, method: route.method, ...(background === true ? { headers: { [BACKGROUND_HEADER]: '1' } } : {}) }), 'json')
      if (route.method !== 'GET') noteAdminWrite()
      return answer
    } catch (e) {
      throw toApiError(e)
    }
  }
  return <T>(route: ApiRoute, options: ApiRequestOptions = {}): Promise<T> => retryAfterReauth(() => once<T>(route, options), reauth.request)
}
