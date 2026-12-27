import type { ListPage, MediaItem } from '#kestrel-admin/types/api'
import { inBlocks } from './in-blocks'
import type { ApiClient } from '../actions/types'
import type { ApiRoute } from './capabilities'

/** Looks files up in the library by id, in blocks, and asks again for the ids an answer left out until an answer adds none, so a server that answers fewer ids per request than it was sent never makes a file look gone. Answers the files found; an id missing from the answer is not in the library. */
export async function lookUpMedia(
  api: ApiClient,
  route: ApiRoute,
  ids: readonly string[],
  locale?: string,
): Promise<MediaItem[]> {
  const found: MediaItem[] = []
  for (const block of inBlocks(ids)) {
    for (let rest = block; rest.length;) {
      const page = await api<ListPage<MediaItem>>(route, {
        query: { ids: rest.join(','), ...(locale ? { locale } : {}) },
      })
      const answered = new Set(page.items.map((item) => item.id))
      const next = rest.filter((id) => !answered.has(id))
      found.push(...page.items.filter((item) => rest.includes(item.id)))
      if (next.length === rest.length) break
      rest = next
    }
  }
  return found
}
