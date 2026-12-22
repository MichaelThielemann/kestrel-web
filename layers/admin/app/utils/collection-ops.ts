
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { isMountReferrer } from './referrer-label'

export interface BatchDeleteReport {
  count: number
  referencedCount: number
  referenced: { id: string; referrers: number }[]
  references: ReferenceTo[]
  /** How many of the records a collection is mounted under, which the server refuses to delete. */
  mountedCount: number
  /** How many of the records other records refer to besides a mount. */
  plainCount: number
  checked: boolean
  verifiable: boolean
  /** The ids in the order to delete them: every record after the selected ones that refer to it, and those that stay last. */
  order: string[]
  /** The reference check stopped because the session expired; nothing may be deleted until it is signed in again. */
  sessionExpired?: boolean
}

export function buildDeleteReport(ids: string[], referencesById: Map<string, ReferenceTo[]> = new Map(), checked = false, collection?: string, verifiable = true): BatchDeleteReport {
  const deleting = new Set(ids)
  const referrersOf = (id: string) => (referencesById.get(id) ?? []).filter((r) => !(collection && r.type === collection && r.id === id))
  const going = new Set<string>()
  const goesFirst = (r: ReferenceTo) => r.type === collection && deleting.has(r.id) && going.has(r.id)
  for (let size = -1; size < going.size;) {
    size = going.size
    for (const id of ids) if (referrersOf(id).every(goesFirst)) going.add(id)
  }
  const external = (id: string) => referrersOf(id).filter((r) => !goesFirst(r))
  const referenced = ids
    .map((id) => ({ id, referrers: external(id).length }))
    .filter((r) => r.referrers > 0)
  return {
    count: ids.length,
    referencedCount: referenced.length,
    referenced,
    references: ids.flatMap((id) => external(id)),
    mountedCount: ids.filter((id) => external(id).some(isMountReferrer)).length,
    plainCount: ids.filter((id) => external(id).some((r) => !isMountReferrer(r))).length,
    checked,
    verifiable,
    order: [...going, ...ids.filter((id) => !going.has(id))],
  }
}
