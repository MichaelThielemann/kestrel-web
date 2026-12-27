import type { CollectionTrashItem, MediaTrashItem } from '#kestrel-admin/types/api'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from './capabilities'
import { readPages } from './list-reader'

const SCANNED = 1000

/** What a reference leads to: a collection or `media`, and the id there. */
export interface ReferenceTarget {
  to: string
  id: string
}

export const targetKey = ({ to, id }: ReferenceTarget): string => `${to} ${id}`

/** Which of `targets` still lie in the trash, by `targetKey`, each with its row there; a trash that is missing, not readable or longer than what is scanned tells nothing. */
export async function trashedTargets(
  api: ApiClient,
  capabilities: CapabilityResolver,
  targets: readonly ReferenceTarget[],
): Promise<Map<string, CollectionTrashItem | MediaTrashItem>> {
  const found = new Map<string, CollectionTrashItem | MediaTrashItem>()
  await Promise.all(
    [...new Set(targets.map(({ to }) => to))].map(async (to) => {
      const wanted = new Set(targets.filter((target) => target.to === to).map(({ id }) => id))
      const scan = async <T extends CollectionTrashItem | MediaTrashItem>(
        route: Parameters<typeof readPages<T>>[1]['route'],
        maxLimit: number | undefined,
        idOf: (item: T) => string,
      ) => {
        const held = (items: readonly T[]) => items.filter((item) => wanted.has(idOf(item)))
        const read = await readPages<T>(api, {
          route,
          maxLimit,
          query: {},
          most: SCANNED,
          enough: (items) => held(items).length >= wanted.size,
        }).catch(() => null)
        for (const item of held(read?.rows ?? [])) found.set(targetKey({ to, id: idOf(item) }), item)
      }
      if (to === 'media' && capabilities.has('listMediaTrash'))
        await scan<MediaTrashItem>(
          capabilities.route('listMediaTrash'),
          capabilities.maxLimit('listMediaTrash'),
          (item) => item.id,
        )
      else if (capabilities.hasVerb(to, 'trash'))
        await scan<CollectionTrashItem>(
          capabilities.verbRoute(to, 'trash'),
          capabilities.verbMaxLimit(to, 'trash'),
          (item) => (item.kind === 'document' ? item.documentId : ''),
        )
    }),
  )
  return found
}
