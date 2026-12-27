import { isRecord, type Api } from './api.ts'

const PAGE = 100

async function trashedOf(api: Api, documents: readonly string[]): Promise<string[]> {
  const wanted = new Set(documents)
  const ids: string[] = []
  for (let offset = 0; ; offset += PAGE) {
    const { items } = await api.call('GET', `/admin/pages/trash?limit=${PAGE}&offset=${offset}`)
    if (!Array.isArray(items)) throw new Error('the trash of the pages answered without items')
    for (const entry of items)
      if (
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        typeof entry.documentId === 'string' &&
        wanted.has(entry.documentId)
      )
        ids.push(entry.id)
    if (items.length < PAGE) return ids
  }
}

/** Deletes the just trashed pages `documents` for good: the trash takes the ids of its entries, not those of the documents. */
export async function purgeTrashed(api: Api, documents: readonly string[]): Promise<void> {
  const ids = await trashedOf(api, documents)
  for (let from = 0; from < ids.length; from += PAGE)
    await api.call('POST', '/admin/pages/trash/purge', { ids: ids.slice(from, from + PAGE) })
}

/** Restores the just trashed page `document` in the languages that were deleted with it, public ones included. */
export async function restoreTrashed(api: Api, document: string): Promise<void> {
  const [id] = await trashedOf(api, [document])
  if (id === undefined) throw new Error(`page ${document} is not in the trash`)
  await api.call('POST', `/admin/pages/trash/${id}/restore?confirmed=true`, {})
}
