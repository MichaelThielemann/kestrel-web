import { onUnmounted, watch, type WatchStopHandle } from 'vue'
import { useRoute, useRouter } from '#imports'
import type { MediaItem } from '#kestrel-admin/types/api'
import { lookUpMedia } from '../utils/media-lookup'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** Opens the file named by the `file` query of the media page in the viewer and drops the parameter, so a link to one file from elsewhere in the admin lands on that file and the address bar stays on the library. A file the library does not hold is reported in a warning toast, a failed lookup in an error toast. */
export function useMediaFileLink(open: (file: MediaItem) => void) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { primary } = useContentLocales()
  const { t } = useT()
  const toast = useToast()
  const route = useRoute()
  const router = useRouter()

  async function openLinked(id: string) {
    const rest = Object.fromEntries(Object.entries(route.query).filter(([key]) => key !== 'file'))
    await router.replace({ query: rest })
    if (!capabilities.has('listMedia')) return
    try {
      const [item] = await lookUpMedia(api, capabilities.route('listMedia'), [id], primary.value)
      if (item) open(item)
      else toast.warning(t('field.media.notFound'))
    } catch (e) {
      toast.error(apiErrorDisplay(t, e, t('media.fileLookupError')))
    }
  }

  function check(value: unknown) {
    if (typeof value === 'string' && value) void openLinked(value)
  }

  check(route.query.file)
  const stop: WatchStopHandle = watch(() => route.query.file, check)
  onUnmounted(stop)
}
