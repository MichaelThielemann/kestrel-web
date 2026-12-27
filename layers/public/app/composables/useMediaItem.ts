import type { Ref } from 'vue'
import type { NuxtApp } from '#app'
import { reportRequestProblem, requestFailure } from '../utils/render-problems'
import { toPublicMedia, type MediaAnswer, type PublicMediaItem } from '../utils/public-shapes'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useApi } from '#kestrel-core/app/composables/useApi'

function onMediaError(nuxtApp: NuxtApp, path: string, mediaId: string, e: unknown): null {
  if (apiErrorStatus(e) === 404) return null
  if (import.meta.server) reportRequestProblem(nuxtApp, `media "${mediaId}"`, path, requestFailure(e), e)
  else console.error(`useMediaItem: media "${mediaId}" could not be loaded: ${requestFailure(e)}`)
  throw e
}

/**
 * Reads a media item by id, keyed `media:<id>:<locale>`, and keeps its public fields only. A 404 resolves quietly to
 * `null`; any other failure sets `error` and leaves `data` `null`, and a server render that hits it records a render
 * problem for the page. Reads only by id (public anonymous reads never list).
 */
export function useMediaItem(id: () => string | null, locale: Ref<string>) {
  const api = useApi()
  const nuxtApp = useNuxtApp()
  const path = useRoute().path

  return useAsyncData<MediaAnswer | null, unknown, PublicMediaItem | null>(
    () => `media:${id() ?? ''}:${locale.value}`,
    () => {
      const mediaId = id()
      if (!mediaId) return Promise.resolve(null)
      return api<MediaAnswer>(`/media/${encodeURIComponent(mediaId)}`, { query: { locale: locale.value } }).catch(
        (e: unknown) => onMediaError(nuxtApp, path, mediaId, e),
      )
    },
    { watch: [id, locale], default: () => null, transform: (item) => (item ? toPublicMedia(item) : null) },
  )
}
