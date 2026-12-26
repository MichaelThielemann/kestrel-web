import type { DeliveryEntry } from '#kestrel-admin/types/api'

/** Whether the last render of an output failed and delivery-static still has attempts left for it. */
export function isRetrying(entry: DeliveryEntry): boolean {
  if (!entry.stale || entry.staleFailed || entry.state === 'draft' || entry.state === 'withheld') return false
  return entry.state === 'error' || entry.staleError !== null
}

/** Whether the output has files visitors can reach. */
export function isOnline(entry: DeliveryEntry): boolean {
  if (entry.state === 'draft') return false
  if (entry.state === 'withheld') return entry.withheld?.filesKept === true
  return entry.state === 'live' || !!entry.path
}
