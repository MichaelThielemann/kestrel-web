import type { ListPage } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'

const MOST = 200
const UNSTATED = 100

type Row = Record<string, unknown>

/** The verb a list is read with: every entry, or those with a working copy. */
export type ListVerb = 'listAll' | 'listWorkingCopies'

export interface EntriesWanted {
  collection: string
  verb: ListVerb
  sort: string
  locale: string | undefined
  background?: boolean
  /** Ends the reading, which then resolves with `null`. */
  signal?: AbortSignal | undefined
  /** After each request: what was read so far and how many entries the server counts. */
  onBatch?: (read: readonly Row[], total: number) => void
}

export interface EntriesRead {
  /** Each entry once, in its last state. */
  rows: Row[]
  /** How many entries the server counts; `rows` has fewer where it leaves some out, such as a working copy of an entry in the trash. */
  total: number
  /** The list changed while it was read, so that an entry may be missing. */
  moved: boolean
}

/** How many entries a request may ask for: what the route serves, at most 200. */
export function batchSize(capabilities: Pick<ActionDeps['capabilities'], 'verbMaxLimit'>, collection: string, verb: ListVerb): number {
  return Math.min(MOST, capabilities.verbMaxLimit(collection, verb) ?? UNSTATED)
}

async function readOnce({ api, capabilities }: Deps, wanted: EntriesWanted): Promise<EntriesRead | null> {
  const { collection, verb, sort, locale, background, signal, onBatch } = wanted
  const route = capabilities.verbRoute(collection, verb)
  const limit = batchSize(capabilities, collection, verb)
  const stopped = () => signal?.aborted === true
  const cutShort = capabilities.verbMaxLimit(collection, verb) === undefined
  const rows = new Map<string, Row>()
  let total: number | undefined
  let moved = false
  for (let offset = 0; total === undefined || offset < total;) {
    const page = await api<ListPage<Row>>(route, { query: { limit, offset, sort, ...(locale === undefined ? {} : { locale }) }, ...(background === undefined ? {} : { background }), ...(signal === undefined ? {} : { signal }) })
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
    offset += cutShort ? page.items.length || limit : limit
  }
  return { rows: [...rows.values()], total: total ?? 0, moved }
}

type Deps = { api: ActionDeps['api'], capabilities: Pick<ActionDeps['capabilities'], 'verbRoute' | 'verbMaxLimit'> }

/** Reads every entry of a list, request by request, and once more from the start where the list changed meanwhile. Rejects with the error of a request that failed. */
export async function readEntries(deps: Deps, wanted: EntriesWanted): Promise<EntriesRead | null> {
  try {
    const read = await readOnce(deps, wanted)
    return read?.moved === true ? await readOnce(deps, wanted) : read
  } catch (e) {
    if (wanted.signal?.aborted === true) return null
    throw e
  }
}
