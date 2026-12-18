import { computed, ref, watch, type Ref } from 'vue'
import type { MediaItem, ReferenceTo } from '#kestrel-admin/types/api'
import { inBlocks } from '../actions/mediaPrecheck'
import type { LibraryItem } from '../utils/library'
import { uniquePages } from '../utils/media-removal'
import { useAdminApi } from './useAdminApi'
import { useCapabilities } from './useCapabilities'

/** Which files the library shows by their use: every file, only those a page uses, or only those none uses. */
export type MediaUsageFilter = 'all' | 'used' | 'unused'

/** Reads `value` as a usage filter; anything else is `all`. */
export function parseMediaUsageFilter(value: unknown): MediaUsageFilter {
  return value === 'used' || value === 'unused' ? value : 'all'
}

/** Whether `item` stays listed under `filter` when `count` is the number of pages using it, or null while unknown. Folders and files of unknown use always stay. */
export function keepsForUsage(item: LibraryItem, filter: MediaUsageFilter, count: number | null): boolean {
  if (filter === 'all' || item.type !== 'file' || count === null) return true
  return filter === 'used' ? count > 0 : count === 0
}

/**
 * How many pages use each file of the listed page, read with one request per block of 200 ids whenever the listed files change, and a filter by use over that page.
 * Without the bulk lookup, or when it fails, every count is unknown and the filter keeps every file.
 */
export function useMediaUsage(files: Ref<readonly MediaItem[]>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const available = computed(() => capabilities.has('mediaReferrersMany'))
  const refs = ref<ReadonlyMap<string, ReferenceTo[]>>(new Map())
  const filter = ref<MediaUsageFilter>('all')
  let request = 0

  async function load(ids: readonly string[]): Promise<void> {
    const mine = ++request
    if (!ids.length || !available.value) {
      refs.value = new Map()
      return
    }
    const found = new Map<string, ReferenceTo[]>()
    try {
      for (const block of inBlocks(ids)) {
        const answer = await api<Record<string, ReferenceTo[] | undefined>>(capabilities.route('mediaReferrersMany'), { query: { ids: block.join(',') } })
        for (const id of block) found.set(id, uniquePages(answer[id] ?? []))
      }
    } catch {
      found.clear()
    }
    if (mine === request) refs.value = found
  }

  watch(files, (list) => { void load(list.map((f) => f.id)) }, { immediate: true })

  function countOf(id: string): number | null {
    return refs.value.get(id)?.length ?? null
  }

  function keeps(item: LibraryItem): boolean {
    return keepsForUsage(item, filter.value, item.type === 'file' ? countOf(item.file.id) : null)
  }

  function setFilter(value: MediaUsageFilter): void {
    filter.value = value
  }

  return { available, filter, countOf, keeps, setFilter }
}
