import type { ListPage } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'

const PARALLEL_READS = 6
const PAGE = 100

/** Which entries to ask for, in which language, and the field that holds their state. */
export interface StatesWanted {
  collection: string
  field: string
  locale: string | undefined
  ids: readonly string[]
  /** How many entries the collection has, where that is known. */
  entries: number | undefined
}

async function inBatches<T>(all: readonly T[], read: (one: T) => Promise<void>): Promise<void> {
  for (let from = 0; from < all.length; from += PARALLEL_READS) await Promise.all(all.slice(from, from + PARALLEL_READS).map(read))
}

/**
 * The state of each entry: from the pages of the list where that takes fewer requests than one per entry, else entry by
 * entry. One that could not be read is absent.
 */
export async function readStates({ api, capabilities }: Pick<ActionDeps, 'api' | 'capabilities'>, { collection, field, locale, ids, entries }: StatesWanted): Promise<ReadonlyMap<string, unknown>> {
  const states = new Map<string, unknown>()
  const query = locale === undefined ? {} : { locale }
  const limit = Math.min(PAGE, capabilities.verbMaxLimit(collection, 'listAll') ?? PAGE)
  const pages = entries === undefined || !capabilities.hasVerb(collection, 'listAll') ? Infinity : Math.ceil(entries / limit)
  let failed = false
  if (pages < ids.length) {
    const wanted = new Set(ids)
    await inBatches(Array.from({ length: pages }, (_, n) => n * limit), async (offset) => {
      try {
        const page = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(collection, 'listAll'), { query: { limit, offset, sort: 'id', ...query } })
        for (const entry of page.items) if (wanted.has(String(entry.id))) states.set(String(entry.id), entry[field])
      } catch {
        failed = true
      }
    })
  }
  if (failed) return states
  await inBatches(ids.filter((id) => !states.has(id)), async (id) => {
    try {
      const entry = await api<Record<string, unknown>>(capabilities.verbRoute(collection, 'readAny', { id }), locale === undefined ? {} : { query })
      states.set(id, entry[field])
    } catch {
      return
    }
  })
  return states
}
