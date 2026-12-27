import { MOUNT_PATH } from '../../mount-path'
import { boundaryCast } from '../utils/cast'
import { ApiError, refuseAnswerFromFront, toApiError } from '../utils/api-error'
import { isStaticDelivery } from '../utils/static-delivery'
import { setRequestId } from '../utils/request-id'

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
  const client = $fetch.create({
    baseURL: MOUNT_PATH,
    retry: 0,
    credentials: 'same-origin',
    onRequest: setRequestId,
    onResponse: refuseAnswerFromFront,
  })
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
