import type { ListPage } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'

const PARALLEL_READS = 6
const PAGE = 100

/** Which entries to ask for, in which language, and the field to read. */
export interface FieldWanted {
  collection: string
  field: string
  locale: string | undefined
  ids: readonly string[]
  /** How many entries the collection has, where that is known. */
  entries: number | undefined
  background?: boolean
}

async function inBatches<T>(all: readonly T[], read: (one: T) => Promise<void>): Promise<void> {
  for (let from = 0; from < all.length; from += PARALLEL_READS)
    await Promise.all(all.slice(from, from + PARALLEL_READS).map(read))
}

/**
 * One field of each entry, such as its state or its name: from the pages of the list where that takes fewer requests than one per entry, else entry by
 * entry. One that could not be read is absent.
 */
export async function readField(
  { api, capabilities }: Pick<ActionDeps, 'api' | 'capabilities'>,
  { collection, field, locale, ids, entries, background = false }: FieldWanted,
): Promise<ReadonlyMap<string, unknown>> {
  const values = new Map<string, unknown>()
  const query = locale === undefined ? {} : { locale }
  const limit = Math.min(PAGE, capabilities.verbMaxLimit(collection, 'listAll') ?? PAGE)
  const pages =
    entries === undefined || !capabilities.hasVerb(collection, 'listAll') ? Infinity : Math.ceil(entries / limit)
  let failed = false
  if (pages < ids.length) {
    const wanted = new Set(ids)
    await inBatches(
      Array.from({ length: pages }, (_, n) => n * limit),
      async (offset) => {
        try {
          const page = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(collection, 'listAll'), {
            query: { limit, offset, sort: 'id', ...query },
            background,
          })
          for (const entry of page.items) if (wanted.has(String(entry.id))) values.set(String(entry.id), entry[field])
        } catch {
          failed = true
        }
      },
    )
  }
  if (failed) return values
  await inBatches(
    ids.filter((id) => !values.has(id)),
    async (id) => {
      try {
        const entry = await api<Record<string, unknown>>(capabilities.verbRoute(collection, 'readAny', { id }), {
          ...(locale === undefined ? {} : { query }),
          background,
        })
        values.set(id, entry[field])
      } catch {
        return
      }
    },
  )
  return values
}
