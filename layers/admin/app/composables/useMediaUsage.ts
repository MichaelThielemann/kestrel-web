import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import type { MediaItem, ReferenceTo, ReferrersManyAnswer } from '#kestrel-admin/types/api'
import { inBlocks } from '../utils/in-blocks'
import type { LibraryItem } from '../utils/library'
import { uniquePages } from '../utils/media-removal'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { useAdminApi } from './useAdminApi'
import { useCapabilities } from './useCapabilities'
import { useT } from './useT'

/** Which files the library shows by their use: every file, only those something uses, or only those nothing uses. */
export type MediaUsageFilter = 'all' | 'used' | 'unused'

/** Reads `value` as a usage filter; anything else is `all`. */
export function parseMediaUsageFilter(value: unknown): MediaUsageFilter {
  return value === 'used' || value === 'unused' ? value : 'all'
}

/** Whether `item` stays listed under `filter` when `count` is the number of places using it, or null while unknown. Folders always stay; a file of unknown use stays only without a filter. */
export function keepsForUsage(item: LibraryItem, filter: MediaUsageFilter, count: number | null): boolean {
  if (filter === 'all' || item.type !== 'file') return true
  if (count === null) return false
  return filter === 'used' ? count > 0 : count === 0
}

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
  const refs = ref<ReadonlyMap<string, ReferenceTo[]>>(new Map())
  const filter = ref<MediaUsageFilter>('all')
  const state = ref<MediaUsageState>('idle')
  let request = 0

  async function load(ids: readonly string[]): Promise<void> {
    const mine = ++request
    if (!ids.length || !available.value) {
      refs.value = new Map()
      state.value = 'idle'
      return
    }
    state.value = 'loading'
    const found = new Map<string, ReferenceTo[]>()
    try {
      for (const block of inBlocks(ids)) {
        const answer = (await api<ReferrersManyAnswer>(capabilities.route('mediaReferrersMany'), { query: { ids: block.join(',') } })).referrers
        for (const id of block) found.set(id, uniquePages(answer[id] ?? []))
      }
    } catch (e) {
      if (mine !== request) return
      failure.value = apiErrorDisplay(t, e, t('media.usage.listFailed'))
      refs.value = new Map()
      state.value = 'failed'
      return
    }
    if (mine !== request) return
    refs.value = found
    state.value = 'ready'
  }

  function refresh(): void {
    void load(files.value.map((f) => f.id))
  }

  watch(files, refresh, { immediate: true })

  function onFocus(): void {
    if (state.value !== 'loading') refresh()
  }
  onMounted(() => { if (import.meta.client) window.addEventListener('focus', onFocus) })
  onUnmounted(() => { if (import.meta.client) window.removeEventListener('focus', onFocus) })

  function countOf(id: string): number | null {
    return refs.value.get(id)?.length ?? null
  }

  function keeps(item: LibraryItem): boolean {
    return keepsForUsage(item, filter.value, item.type === 'file' ? countOf(item.file.id) : null)
  }

  function setFilter(value: MediaUsageFilter): void {
    filter.value = value
  }

  return { available, state, failure, filter, countOf, keeps, setFilter, refresh }
}
