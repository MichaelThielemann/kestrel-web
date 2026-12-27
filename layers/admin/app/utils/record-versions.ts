import type { ActionDeps } from '../actions/types'
import { boundaryCast } from '#kestrel/cast'

const PARALLEL_READS = 6

/** The `updatedAt` each entry was shown with: null where it could not be read, absent where the account may not read it. */
export type RecordVersions = ReadonlyMap<string, number | null>

/** The versions of `ids`: as `listed`, else read now, for a view such as the page tree whose rows carry none. */
export async function readVersions(
  deps: Pick<ActionDeps, 'api' | 'capabilities'>,
  collection: string,
  ids: readonly string[],
  listed: (id: string) => number | null,
): Promise<RecordVersions> {
  const versions = new Map<string, number | null>()
  const missing: string[] = []
  for (const id of ids) {
    const version = listed(id)
    if (version === null) missing.push(id)
    else versions.set(id, version)
  }
  if (!deps.capabilities.hasVerb(collection, 'readAny')) return versions
  for (let from = 0; from < missing.length; from += PARALLEL_READS) {
    await Promise.all(
      missing.slice(from, from + PARALLEL_READS).map(async (id) => {
        const entry = await deps
          .api<unknown>(deps.capabilities.verbRoute(collection, 'readAny', { id }))
          .catch(() => null)
        const { updatedAt } = boundaryCast<{ updatedAt?: unknown }>(entry ?? {}, 'json')
        versions.set(id, typeof updatedAt === 'number' ? updatedAt : null)
      }),
    )
  }
  return versions
}
