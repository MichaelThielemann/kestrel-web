export interface DraftEntry {
  values: Record<string, unknown>
  /** The fields of `values` whose empty value stands for `null`; missing in a draft that was written without them. */
  nulls?: string[]
  /** The `updatedAt` of the record the draft was started from; `null` for a record that was never saved. */
  updatedAt: number | null
  savedAt: number
}

/** Where unsaved editor content is kept between visits. Every method resolves, also when the storage is unavailable. */
export interface DraftStore {
  get: (key: string) => Promise<DraftEntry | undefined>
  put: (key: string, entry: DraftEntry) => Promise<void>
  remove: (key: string) => Promise<void>
}

/** One draft per site (the app's base URL), account, collection, record and language, so none of them sees another's. */
export function draftKey(site: string, account: string, collection: string, id: string, locale: string): string {
  return JSON.stringify([site, account, collection, id, locale])
}

export const noDraftStore: DraftStore = {
  get: () => Promise.resolve(undefined),
  put: () => Promise.resolve(),
  remove: () => Promise.resolve(),
}

const DATABASE = 'kestrel-admin-drafts'
const STORE = 'drafts'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = factory.open(DATABASE, 1)
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(STORE)
    }
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error ?? new Error('IndexedDB could not be opened'))
    opening.onblocked = () => reject(new Error('IndexedDB is blocked'))
  })
}

/**
 * A store over IndexedDB. Without a factory, or when the database cannot be opened (a private window), it keeps nothing
 * and every call resolves as if the draft did not exist.
 */
export function createIndexedDbDraftStore(factory: IDBFactory | undefined): DraftStore {
  if (!factory) return noDraftStore
  let opened: Promise<IDBDatabase | null> | null = null
  const database = (): Promise<IDBDatabase | null> => (opened ??= openDatabase(factory).catch(() => null))

  async function run<T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T | undefined> {
    const db = await database()
    if (!db) return undefined
    try {
      return await request(action(db.transaction(STORE, mode).objectStore(STORE)))
    } catch {
      return undefined
    }
  }

  return {
    get: async (key) => {
      const entry: unknown = await run('readonly', (store) => store.get(key))
      return isDraftEntry(entry) ? entry : undefined
    },
    put: async (key, entry) => {
      await run('readwrite', (store) => store.put(entry, key))
    },
    remove: async (key) => {
      await run('readwrite', (store) => store.delete(key))
    },
  }
}

function isDraftEntry(value: unknown): value is DraftEntry {
  if (typeof value !== 'object' || value === null || !('values' in value) || !('savedAt' in value)) return false
  return typeof value.values === 'object' && value.values !== null && typeof value.savedAt === 'number'
}

let browserStore: DraftStore | undefined

/** The browser's IndexedDB, one store with one connection for the whole page, or no storage on the server and without IndexedDB. */
export function browserDraftStore(): DraftStore {
  if (!import.meta.client) return noDraftStore
  return (browserStore ??= createIndexedDbDraftStore(globalThis.indexedDB))
}
