import type { ListPage } from '#kestrel-admin/types/api'
import type { ActionDeps, ApiClient } from '../actions/types'
import type { ApiRoute } from './capabilities'

const MOST = 200
const UNSTATED = 100

type Row = Record<string, unknown>

/** The verb a list is read with: every entry, or those with a working copy. */
export type ListVerb = 'listAll' | 'listWorkingCopies'

export interface PagesWanted<T> {
  route: ApiRoute
  /** The most entries a request may ask for, as the route states it. */
  maxLimit: number | undefined
  /** What the list is read with, its order included, without `limit` and `offset`. */
  query: Readonly<Record<string, unknown>>
  background?: boolean
  /** Ends the reading, which then resolves with `null`. */
  signal?: AbortSignal | undefined
  /** After each request: what was read so far and how many entries the server counts. */
  onBatch?: (read: readonly T[], total: number) => void
}

export interface EntriesWanted extends Pick<PagesWanted<Row>, 'background' | 'signal' | 'onBatch'> {
  collection: string
  verb: ListVerb
  sort: string
  locale: string | undefined
}

export interface EntriesRead<T = Row> {
  /** Each entry once, in its last state. */
  rows: T[]
  /** How many entries the server counts; `rows` has fewer where it leaves some out, such as a working copy of an entry in the trash. */
  total: number
  /** The list changed while it was read, so that an entry may be missing. */
  moved: boolean
}

async function readOnce<T extends { id?: unknown }>(api: ApiClient, wanted: PagesWanted<T>): Promise<EntriesRead<T> | null> {
  const { route, maxLimit, query, background, signal, onBatch } = wanted
  const limit = Math.min(MOST, maxLimit ?? UNSTATED)
  const stopped = () => signal?.aborted === true
  const rows = new Map<string, T>()
  let total: number | undefined
  let moved = false
  for (let offset = 0; total === undefined || offset < total;) {
    const page = await api<ListPage<T>>(route, { query: { limit, offset, ...query }, ...(background === undefined ? {} : { background }), ...(signal === undefined ? {} : { signal }) })
    if (stopped()) return null
    moved ||= total !== undefined && total !== page.total
    total = page.total
    for (const row of page.items) {
      const id = String(row.id)
      moved ||= rows.has(id)
      rows.set(id, row)
    }
    onBatch?.([...rows.values()], total)
    if (stopped()) return null
    offset += maxLimit === undefined ? page.items.length || limit : limit
  }
  return { rows: [...rows.values()], total: total ?? 0, moved }
}

/** Reads every entry a route lists, request by request, and once more from the start where the list changed meanwhile. Rejects with the error of a request that failed. */
export async function readPages<T extends { id?: unknown }>(api: ApiClient, wanted: PagesWanted<T>): Promise<EntriesRead<T> | null> {
  try {
    const read = await readOnce(api, wanted)
    return read?.moved === true ? await readOnce(api, wanted) : read
  } catch (e) {
    if (wanted.signal?.aborted === true) return null
    throw e
  }
}

type Deps = { api: ActionDeps['api'], capabilities: Pick<ActionDeps['capabilities'], 'verbRoute' | 'verbMaxLimit'> }

/** Reads every entry of a collection as `readPages` does. */
export async function readEntries({ api, capabilities }: Deps, { collection, verb, sort, locale, ...reading }: EntriesWanted): Promise<EntriesRead | null> {
  return readPages<Row>(api, {
    ...reading, route: capabilities.verbRoute(collection, verb), maxLimit: capabilities.verbMaxLimit(collection, verb),
    query: { sort, ...(locale === undefined ? {} : { locale }) },
  })
}
