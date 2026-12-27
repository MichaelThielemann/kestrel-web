import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { LibraryItem } from '../utils/library'
import { keepsForUsage, readUse, type MediaUsageFilter } from '../utils/media-use'
import { apiErrorDisplay } from '../utils/api-failure'
import { askingAs } from '../utils/asking-as'
import type { DisplayText } from '../utils/display-text'
import { pauseOf, type ServerPause } from '../utils/server-pause'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { usePauseRetry } from './usePauseRetry'
import { useAdminApi } from './useAdminApi'
import { useCapabilities } from './useCapabilities'
import { useT } from './useT'

/** Where the bulk lookup of the listed page stands. */
export type MediaUsageState = 'idle' | 'loading' | 'ready' | 'failed'

/**
 * How many places use each file of the listed page, read with one request per block of 200 ids whenever the listed files change, when the window regains focus and on `refresh()`, and a filter by use over that page.
 * Without the bulk lookup every count is unknown. When the lookup fails, every count is unknown and `state` is `failed`; a missing count is never read as unused.
 */
export function useMediaUsage(files: Ref<readonly MediaItem[]>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const failure = ref<DisplayText>('')
  const available = computed(() => capabilities.has('mediaReferrersMany'))
  const counts = ref<ReadonlyMap<string, number>>(new Map())
  const filter = ref<MediaUsageFilter>('all')
  const state = ref<MediaUsageState>('idle')
  const pause = ref<ServerPause | null>(null)
  let request = 0

  async function load(ids: readonly string[], quiet = false, background?: boolean): Promise<void> {
    const mine = ++request
    if (!ids.length || !available.value) {
      counts.value = new Map()
      state.value = 'idle'
      pause.value = null
      return
    }
    if (!quiet) state.value = 'loading'
    let found: ReadonlyMap<string, number>
    try {
      found = await readUse(askingAs(api, background), capabilities.route('mediaReferrersMany'), ids)
    } catch (e) {
      if (mine !== request) return
      failure.value = apiErrorDisplay(t, e, t('media.usage.listFailed'))
      counts.value = new Map()
      state.value = 'failed'
      pause.value = pauseOf(toApiError(e))
      return
    }
    if (mine !== request) return
    counts.value = found
    state.value = 'ready'
    pause.value = null
  }

  function refresh(): void {
    void load(files.value.map((f) => f.id))
  }

  watch(files, refresh, { immediate: true })
  usePauseRetry(
    () => pause.value,
    (background) =>
      load(
        files.value.map((f) => f.id),
        true,
        background,
      ),
  )

  function onFocus(): void {
    if (state.value !== 'loading') refresh()
  }
  onMounted(() => {
    if (import.meta.client) window.addEventListener('focus', onFocus)
  })
  onUnmounted(() => {
    if (import.meta.client) window.removeEventListener('focus', onFocus)
  })

  function countOf(id: string): number | null {
    return counts.value.get(id) ?? null
  }

  function keeps(item: LibraryItem): boolean {
    return keepsForUsage(item, filter.value, item.type === 'file' ? countOf(item.file.id) : null)
  }

  function setFilter(value: MediaUsageFilter): void {
    filter.value = value
  }

  return { available, state, failure, pause, filter, countOf, keeps, setFilter, refresh }
}
