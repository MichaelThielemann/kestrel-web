import type { ReferrersManyAnswer } from '#kestrel-admin/types/api'
import type { ApiClient } from '../actions/types'
import type { ApiRoute } from './capabilities'
import { inBlocks } from './in-blocks'
import type { LibraryItem } from './library'
import { uniquePages } from './media-removal'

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

/** How many entries use each file of `ids`, those the account may not read included, asked in one request per block of 200. Rejects with the error of a request that failed or that `signal` stopped. */
export async function readUse(api: ApiClient, route: ApiRoute, ids: readonly string[], signal?: AbortSignal): Promise<Map<string, number>> {
  const found = new Map<string, number>()
  for (const block of inBlocks(ids)) {
    const { referrers, total } = await api<ReferrersManyAnswer>(route, { query: { ids: block.join(',') }, ...(signal === undefined ? {} : { signal }) })
    for (const id of block) found.set(id, total?.[id] ?? uniquePages(referrers[id] ?? []).length)
  }
  return found
}
