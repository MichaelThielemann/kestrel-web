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
  /** What is kept of each entry. */
  keep?: (row: T) => T
  /** Sends no `limit`, so that each request gets as many entries as the server serves by itself. */
  serverLimit?: boolean
  /** How many entries are wanted; the reading ends with at most that many. */
  most?: number
  /** Ends the reading early once what was read answers the question. */
  enough?: (read: readonly T[]) => boolean
  /** The route counts entries it does not list, so that reading fewer than `total` is no change. */
  leavesOut?: boolean
  /** After each request: what was read so far, how many entries the server counts, and the answer. */
  onBatch?: (read: readonly T[], total: number, page: ListPage<T>) => void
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
  /** How many entries the server counts; `rows` has fewer where the reading ended early or the route leaves some out, such as a working copy of an entry in the trash. */
  total: number
  /** The list changed while it was read, so that an entry may be missing. */
  moved: boolean
}

async function readOnce<T extends { id?: unknown }>(
  api: ApiClient,
  wanted: PagesWanted<T>,
): Promise<EntriesRead<T> | null> {
  const { route, maxLimit, query, background, signal, keep, serverLimit, most, enough, leavesOut, onBatch } = wanted
  const limit = Math.min(MOST, maxLimit ?? UNSTATED)
  const stopped = () => signal?.aborted === true
  const rows = new Map<string, T>()
  let total: number | undefined
  let moved = false
  let expected: string | undefined
  for (let offset = 0; ;) {
    const page = await api<ListPage<T>>(route, {
      query: { ...(serverLimit === true ? {} : { limit }), offset, ...query },
      ...(background === undefined ? {} : { background }),
      ...(signal === undefined ? {} : { signal }),
    })
    if (stopped()) return null
    moved ||= total !== undefined && total !== page.total
    moved ||= expected !== undefined && String(page.items[0]?.id) !== expected
    total = page.total
    for (const [index, row] of page.items.entries()) {
      const id = String(row.id)
      moved ||= rows.has(id) && !(index === 0 && expected !== undefined)
      rows.set(id, keep ? keep(row) : row)
    }
    const read = [...rows.values()]
    onBatch?.(read, total, page)
    if (stopped()) return null
    if ((most !== undefined && read.length >= most) || enough?.(read) === true)
      return { rows: read.slice(0, most), total, moved }
    const served =
      leavesOut === true && maxLimit !== undefined && serverLimit !== true ? limit : page.items.length || limit
    if (offset + served >= total)
      return { rows: read, total, moved: moved || (leavesOut !== true && read.length < total) }
    expected = served > 1 && page.items.length === served ? String(page.items[served - 1]?.id) : undefined
    offset += expected === undefined ? served : served - 1
  }
}

/** Reads every entry a route lists, request by request, and once more from the start where the list changed meanwhile. Each request after a full page starts at the last entry of that page, so that an entry removed or added before it shows. Rejects with the error of a request that failed. */
export async function readPages<T extends { id?: unknown }>(
  api: ApiClient,
  wanted: PagesWanted<T>,
): Promise<EntriesRead<T> | null> {
  try {
    const read = await readOnce(api, wanted)
    return read?.moved === true ? await readOnce(api, wanted) : read
  } catch (e) {
    if (wanted.signal?.aborted === true) return null
    throw e
  }
}

type Deps = { api: ActionDeps['api']; capabilities: Pick<ActionDeps['capabilities'], 'verbRoute' | 'verbMaxLimit'> }

/** Reads every entry of a collection as `readPages` does. */
export async function readListEntries(
  { api, capabilities }: Deps,
  { collection, verb, sort, locale, ...reading }: EntriesWanted,
): Promise<EntriesRead | null> {
  return readPages<Row>(api, {
    ...reading,
    route: capabilities.verbRoute(collection, verb),
    maxLimit: capabilities.verbMaxLimit(collection, verb),
    query: { sort, ...(locale === undefined ? {} : { locale }) },
    leavesOut: verb === 'listWorkingCopies',
  })
}
