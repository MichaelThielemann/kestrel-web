import type { Workflow } from '#kestrel-admin/types/kestrel'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import type { ActionDeps } from '../actions/types'

const PARALLEL_READS = 6

/** Which of the stored entries `ids` are in the live state now; one whose state cannot be read counts, one that is gone does not. */
export async function publicStates(
  { api, capabilities }: Pick<ActionDeps, 'api' | 'capabilities'>,
  collection: string,
  ids: readonly string[],
  workflow: Workflow,
): Promise<ReadonlySet<string>> {
  const wanted = [...new Set(ids)]
  if (!capabilities.hasVerb(collection, 'readAny')) return new Set(wanted)
  const isLive = async (id: string): Promise<boolean> => {
    try {
      const entry = await api<Record<string, unknown>>(capabilities.verbRoute(collection, 'readAny', { id }))
      return entry[workflow.field] === workflow.live
    } catch (e) {
      return toApiError(e).status !== 404
    }
  }
  const live = new Set<string>()
  for (let from = 0; from < wanted.length; from += PARALLEL_READS) {
    await Promise.all(
      wanted.slice(from, from + PARALLEL_READS).map(async (id) => {
        if (await isLive(id)) live.add(id)
      }),
    )
  }
  return live
}
