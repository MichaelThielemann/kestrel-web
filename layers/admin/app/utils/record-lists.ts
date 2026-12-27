/** A listed record reduced to its id and the fields a record picker shows. */
export type ListedRecord = { id: string } & Record<string, unknown>

/** The first page of a shared record list, and the whole list. */
export interface SharedRecordList {
  firstPage: Promise<ListedRecord[]>
  records: Promise<ListedRecord[]>
}

type Entry = SharedRecordList & { generation: number; settledAt: number | null; all: ListedRecord[] }

const FRESH_MS = 30_000
const lists = new Map<string, Entry>()
let generation = 0

/** Marks that the admin changed stored data, so every record list loaded before it is loaded again on next use. */
export function noteAdminWrite(): void {
  generation += 1
}

/** Forgets every record list, for a change of the signed-in user. */
export function clearRecordLists(): void {
  lists.clear()
  generation += 1
}

/** A record of any list loaded so far, without loading anything. */
export function listedRecord(id: string): ListedRecord | undefined {
  for (const entry of lists.values()) {
    const found = entry.all.find((record) => record.id === id)
    if (found !== undefined) return found
  }
  return undefined
}

/**
 * The record list under `key`: a running load, or one that finished less than 30 seconds ago with no admin write
 * since, is shared; otherwise `load` runs. A failed load is not kept.
 */
export function sharedRecordList(
  key: string,
  load: (onFirstPage: (records: ListedRecord[]) => void) => Promise<ListedRecord[]>,
): SharedRecordList {
  const known = lists.get(key)
  if (known && known.generation === generation && (known.settledAt === null || Date.now() - known.settledAt < FRESH_MS))
    return known
  let firstPageArrived: (records: ListedRecord[]) => void = () => undefined
  const firstPage = new Promise<ListedRecord[]>((resolve) => {
    firstPageArrived = resolve
  })
  const records = load(firstPageArrived)
  const entry: Entry = { firstPage, records, generation, settledAt: null, all: [] }
  lists.set(key, entry)
  records.then(
    (all) => {
      firstPageArrived(all)
      entry.all = all
      entry.settledAt = Date.now()
    },
    () => {
      firstPageArrived([])
      if (lists.get(key) === entry) lists.delete(key)
    },
  )
  return entry
}
