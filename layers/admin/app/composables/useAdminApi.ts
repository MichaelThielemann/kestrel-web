import { isNavigationFailure } from 'vue-router'
import { MOUNT_PATH } from '#kestrel-core/mount-path'
import { boundaryCast } from '#kestrel/cast'
import type { ApiClient, ApiRequestOptions } from '../actions/types'
import type { ApiRoute } from '../utils/capabilities'
import { makeReauthInterceptor } from '../utils/reauth'
import { setRequestId } from '#kestrel-core/app/utils/request-id'
import {
  ApiError,
  readRefusal,
  refuseAnswerFromFront,
  toApiError,
  type AnswerContext,
} from '#kestrel-core/app/utils/api-error'
import { retryAfterReauth, useReauth } from './useReauth'
import { hasUnsavedChanges } from './useUnsavedGuard'
import { idleMinutesReached, useIdleLimit } from './useIdleLimit'
import { suspectAccount } from '../utils/account-state'
import { BACKGROUND_HEADER } from '@michaelthielemann/kestrel-contracts/helpers/session-headers'
import { useAccountGuard, type AsAccount } from './useAccountGuard'
import { noteAdminWrite } from '../utils/record-lists'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useSchema } from '#kestrel-admin/composables/useSchema'

export function useAdminApi(): ApiClient {
  const router = useRouter()
  const idleLimit = useIdleLimit()
  const guard = useAccountGuard()
  const onReauth = makeReauthInterceptor({
    currentPath: () => router.currentRoute.value.fullPath,
    reset: () => useAuth().reset(),
    navigate: async (to) => {
      const outcome = await navigateTo(to)
      return outcome !== false && !isNavigationFailure(outcome)
    },
    refreshSchema: () => {
      void useSchema().refresh()
    },
    hasUnsavedChanges,
    idleMinutes: () => idleMinutesReached(idleLimit.value, Date.now()),
  })
  const onResponseError = async (ctx: Parameters<typeof onReauth>[0] & Pick<AnswerContext, 'response'>) => {
    if (ctx.response?.status === 401) suspectAccount()
    await readRefusal(ctx)
    return onReauth(ctx)
  }
  const base = {
    baseURL: MOUNT_PATH,
    retry: 0,
    credentials: 'same-origin',
    onRequest: setRequestId,
    onResponse: refuseAnswerFromFront,
  } as const
  const client = $fetch.create({ ...base, onResponseError })
  const unloading = $fetch.create(base)
  const reauth = useReauth()
  const once = async <T>(
    route: ApiRoute,
    { background, keepalive, quiet, changesNothing, ...options }: ApiRequestOptions,
    asAccount: AsAccount,
  ): Promise<T> => {
    try {
      const refused = background === true ? guard.held() : null
      if (refused !== null) throw refused
      if (route.method !== 'GET') {
        const wait = guard.check(background === true || quiet === true)
        if (wait !== null) {
          if (keepalive === true) {
            wait.catch(() => {})
            throw new ApiError(400, '', 'ACCOUNT_UNCHECKED')
          }
          await wait
        }
      }
      const send = keepalive === true ? unloading : client
      const request = async (account: Record<string, string>): Promise<unknown> => {
        const body: unknown = await send(route.path, {
          ...options,
          method: route.method,
          ...(keepalive === true ? { keepalive: true } : {}),
          headers: { ...account, ...(background === true ? { [BACKGROUND_HEADER]: '1' } : {}) },
        })
        return body
      }
      const answer = boundaryCast<T>(await asAccount(request), 'json')
      if (route.method !== 'GET' && background !== true) noteAdminWrite()
      return answer
    } catch (e) {
      throw toApiError(e, changesNothing ? { write: false } : {})
    }
  }
  return <T>(route: ApiRoute, options: ApiRequestOptions = {}): Promise<T> => {
    const asAccount = guard.forAccount(options.background === true || options.quiet === true)
    const call = () => once<T>(route, options, asAccount)
    return options.keepalive === true ? call() : retryAfterReauth(call, reauth.request)
  }
}
