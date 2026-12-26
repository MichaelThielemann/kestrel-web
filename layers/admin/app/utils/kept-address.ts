import type { ActionDeps } from '../actions/types'
import { askCoveringRule } from '../composables/usePathPreview'
import type { DeliveryEntry } from '../types/api'

/** A delivery entry as the editor reads it. */
export type EditedDelivery = DeliveryEntry & {
  /** After a failed render for another address: no redirect rule covers `path`, so static delivery still shows the previous version there. Absent when one does or the rules cannot be asked. */
  keepsPrevious?: true
}

type AskDeps = Pick<ActionDeps, 'api' | 'capabilities' | 'hasFeature'>

async function uncovered(deps: AskDeps, path: string): Promise<boolean> {
  if (deps.hasFeature?.('redirects') === false) return true
  if (!deps.capabilities.has('matchRedirects')) return false
  return askCoveringRule(deps, path).then((rule) => rule === null, () => false)
}

/** `entries` with `keepsPrevious` where it holds; asks the redirect rules only about an address a failed render left behind. */
export async function withKeptAddress<T extends DeliveryEntry>(deps: AskDeps, entries: readonly T[]): Promise<(T & EditedDelivery)[]> {
  return Promise.all(entries.map(async (entry) => {
    const left = entry.path && entry.failedPath && entry.path !== entry.failedPath ? entry.path : null
    return left !== null && await uncovered(deps, left) ? { ...entry, keepsPrevious: true as const } : entry
  }))
}
