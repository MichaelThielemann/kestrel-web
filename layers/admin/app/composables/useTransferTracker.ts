import { computed, ref, watch, type Ref, type WritableComputedRef } from 'vue'
import { heldAccount } from '../utils/account-state'
import { isOpenUpload } from '../utils/transfer'
import type { TransferJob } from '../types/api'

/** The `localStorage` key that keeps, per browser and account (`<key>:<account id>`), the import started last, so every page can say it still runs. */
export const TRANSFER_IMPORT_KEY = 'kestrel-transfer-import'

/** The `localStorage` key that keeps, per account as above, the last phase the server answered for that import, so the notice shows from the first paint after a reload. */
export const TRANSFER_PHASE_KEY = 'kestrel-transfer-import-phase'

/** The `localStorage` key that keeps, per account as above, the {@link UploadedFile} of the followed import as JSON while its upload is open, at most until the server drops it. */
export const TRANSFER_FILE_KEY = 'kestrel-transfer-import-file'

/** The file an open upload was started with, as this browser knows it: what the server does not tell of an upload. */
export interface UploadedFile {
  name: string
  sha256: string
}

const tracked = ref<string | null>(null)
const uploadedFile = ref<UploadedFile | null>(null)
const latest = ref<TransferJob | null>(null)
const known = ref<string | null>(null)
let loadedFor: string | null = null

function readStored(key: string): string | null {
  if (!import.meta.client || loadedFor === null) return null
  try {
    return localStorage.getItem(`${key}:${loadedFor}`)
  } catch {
    return null
  }
}

function store(key: string, value: string | null) {
  if (!import.meta.client || loadedFor === null) return
  try {
    if (value === null) localStorage.removeItem(`${key}:${loadedFor}`)
    else localStorage.setItem(`${key}:${loadedFor}`, value)
  } catch {
    return
  }
}

function readFile(): UploadedFile | null {
  try {
    const stored: unknown = JSON.parse(readStored(TRANSFER_FILE_KEY) ?? 'null')
    if (typeof stored !== 'object' || stored === null || !('name' in stored) || !('sha256' in stored)) return null
    if ('expiresAt' in stored && typeof stored.expiresAt === 'number' && stored.expiresAt <= Date.now()) {
      store(TRANSFER_FILE_KEY, null)
      return null
    }
    return typeof stored.name === 'string' && typeof stored.sha256 === 'string'
      ? { name: stored.name, sha256: stored.sha256 }
      : null
  } catch {
    return null
  }
}

function keepFile(file: UploadedFile | null, expiresAt?: number) {
  uploadedFile.value = file
  store(TRANSFER_FILE_KEY, file === null ? null : JSON.stringify({ ...file, expiresAt }))
}

const job = computed<TransferJob | null>({
  get: () => latest.value,
  set: (next) => {
    latest.value = next
    known.value = next?.phase ?? null
    store(TRANSFER_PHASE_KEY, known.value)
    if (next !== null && uploadedFile.value !== null)
      keepFile(isOpenUpload(next.phase) ? uploadedFile.value : null, next.expiresAt)
  },
})

const phase = computed(() => latest.value?.phase ?? known.value)

/** Drops the followed import from memory; what is stored stays with its account. */
export function clearTransferTracker(): void {
  loadedFor = null
  tracked.value = null
  latest.value = null
  known.value = null
  uploadedFile.value = null
}

function load(account: string | null): void {
  if (account === null || account === loadedFor) return
  clearTransferTracker()
  loadedFor = account
  tracked.value = readStored(TRANSFER_IMPORT_KEY)
  known.value = tracked.value === null ? null : readStored(TRANSFER_PHASE_KEY)
  uploadedFile.value = tracked.value === null ? null : readFile()
}

/** The import the signed-in account follows, its last known state and phase and the file of its open upload, shared by the import panel and the notice on every page. */
export function useTransferTracker(): {
  id: Ref<string | null>
  job: WritableComputedRef<TransferJob | null>
  phase: Readonly<Ref<string | null>>
  file: Readonly<Ref<UploadedFile | null>>
  track: (id: string | null, file?: UploadedFile | null) => void
} {
  watch(heldAccount, load, { immediate: true, flush: 'sync' })
  function track(id: string | null, file: UploadedFile | null = null) {
    tracked.value = id
    keepFile(id === null ? null : file)
    if (id === null) job.value = null
    store(TRANSFER_IMPORT_KEY, id)
  }
  return { id: tracked, job, phase, file: uploadedFile, track }
}
