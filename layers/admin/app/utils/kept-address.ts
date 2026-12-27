import type { ActionDeps, ApiRequestOptions } from '../actions/types'
import { askCoveringRules } from '../composables/usePathPreview'
import type { DeliveryEntry } from '../types/api'

/** What says whether a page's previous address still shows it. */
export interface KeptAddress {
  /** After a failed render for another address: static delivery still shows the previous version at `path`. Absent when a redirect rule covers it, a move redirects it at once or nobody can tell. */
  keepsPrevious?: true
}

/** A delivery entry as the editor reads it. */
export type EditedDelivery = DeliveryEntry & KeptAddress

type Addresses = Pick<DeliveryEntry, 'path' | 'failedPath'>
type AskDeps = Pick<ActionDeps, 'api' | 'capabilities' | 'hasFeature' | 'keepsPreviousAddress'>

/** The address a failed render for another one left the previous version at. */
export function leftAddress({ path, failedPath }: Addresses): string | null {
  return path && failedPath && path !== failedPath ? path : null
}

async function uncovered(
  deps: AskDeps,
  paths: string[],
  asked?: Pick<ApiRequestOptions, 'background' | 'quiet'>,
): Promise<ReadonlySet<string>> {
  if (paths.length === 0 || deps.keepsPreviousAddress?.() !== true) return new Set()
  if (deps.hasFeature?.('redirects') === false) return new Set(paths)
  if (!deps.capabilities.has('matchRedirects')) return new Set()
  return askCoveringRules(deps, paths, asked).then(
    (rules) => new Set(paths.filter((_path, i) => rules[i] === null)),
    () => new Set(),
  )
}

/** `entries` with `keepsPrevious` where it holds; asks the redirect rules once, about the addresses failed renders left behind. */
export async function withKeptAddress<T extends Addresses>(
  deps: AskDeps,
  entries: readonly T[],
  asked?: Pick<ApiRequestOptions, 'background' | 'quiet'>,
): Promise<(T & KeptAddress)[]> {
  const left = new Set(entries.map(leftAddress).filter((path) => path !== null))
  const kept = await uncovered(deps, [...left], asked)
  return entries.map((entry) =>
    kept.has(leftAddress(entry) ?? '') ? { ...entry, keepsPrevious: true as const } : entry,
  )
}
