import type { DeliveryEntry } from '#kestrel-admin/types/api'

/** Whether the last render of an output failed and delivery-static still has attempts left for it. */
export function isRetrying(entry: DeliveryEntry): boolean {
  if (!entry.stale || entry.staleFailed || entry.state === 'draft' || entry.state === 'withheld') return false
  return entry.state === 'error' || entry.staleError !== null
}
