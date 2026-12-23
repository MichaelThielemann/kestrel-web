import type { ApiErrorDetails, ReferenceTo } from '#kestrel-admin/types/api'

/** The records that refer to the target of a refused request, as the answer's structured `details.referrers` names them. */
export function referrersOf(details: ApiErrorDetails | undefined): ReferenceTo[] {
  const referrers = details?.referrers
  if (!Array.isArray(referrers)) return []
  return referrers.map((r) => ({ type: r.type, id: r.id, fields: r.fields ?? [] }))
}
