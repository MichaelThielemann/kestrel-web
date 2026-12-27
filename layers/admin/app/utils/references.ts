import type { ApiErrorDetails, ReferenceTo, ReferrersManyAnswer } from '#kestrel-admin/types/api'
import type { ApiClient } from '../actions/types'
import type { ApiRoute } from './capabilities'
import { inBlocks } from './in-blocks'
import { uniquePages } from './media-removal'

/** The records that refer to the target of a refused request, as the answer's structured `details.referrers` names them. */
export function referrersOf(details: ApiErrorDetails | undefined): ReferenceTo[] {
  const referrers = details?.referrers
  if (!Array.isArray(referrers)) return []
  return referrers.map((r) => ({ type: r.type, id: r.id, fields: r.fields ?? [] }))
}

/** What uses one document or file: the entries the account may read, and how many there are in all, `hidden` of them out of its sight. */
export interface ReferrersRead { refs: ReferenceTo[], total: number, hidden: number }

/** What uses each of `ids`, asked in one request per block of 200. Rejects with the error of a request that failed or that `signal` stopped. */
export async function readReferrers(api: ApiClient, route: ApiRoute, ids: readonly string[], signal?: AbortSignal): Promise<Map<string, ReferrersRead>> {
  const found = new Map<string, ReferrersRead>()
  for (const block of inBlocks(ids)) {
    const { referrers, total, hidden } = await api<ReferrersManyAnswer>(route, { query: { ids: block.join(',') }, ...(signal === undefined ? {} : { signal }) })
    for (const id of block) {
      const refs = uniquePages(referrers[id] ?? [])
      found.set(id, { refs, total: total?.[id] ?? refs.length, hidden: hidden?.[id] ?? 0 })
    }
  }
  return found
}
