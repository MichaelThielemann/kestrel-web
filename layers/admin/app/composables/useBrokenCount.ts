import { ref } from 'vue'
import type { BrokenLink, BrokenReference } from '#kestrel-admin/types/api'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { usePauseRetry } from '#kestrel-admin/composables/usePauseRetry'
import { useT } from '#kestrel-admin/composables/useT'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { askingAs } from '#kestrel-admin/utils/asking-as'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { pauseOf, type ServerPause } from '#kestrel-admin/utils/server-pause'
import { toApiError } from '#kestrel-core/app/utils/api-error'

/** How many places of the content lead to nothing, as the report of broken references lists them: `null` until read and after a read that failed. Reads again on its own where the server says when. */
export function useBrokenCount() {
  const { t } = useT()
  const capabilities = useCapabilities()
  const api = useAdminApi()
  const count = ref<number | null>(null)
  const error = ref<DisplayText | null>(null)
  const pause = ref<ServerPause | null>(null)

  async function load(background?: boolean) {
    const client = askingAs(api, background)
    try {
      const [refs, links] = await Promise.all([
        capabilities.has('brokenReferences') ? client<BrokenReference[]>(capabilities.route('brokenReferences')) : [],
        capabilities.has('brokenLinks') ? client<BrokenLink[]>(capabilities.route('brokenLinks')) : [],
      ])
      count.value = refs.length + links.filter((l) => l.ok === false).length
      error.value = null
      pause.value = null
    } catch (e) {
      count.value = null
      error.value = apiErrorDisplay(t, e, t('refs.loadError'))
      pause.value = pauseOf(toApiError(e))
    }
  }
  usePauseRetry(() => pause.value, load)
  return { count, error, pause, load }
}
