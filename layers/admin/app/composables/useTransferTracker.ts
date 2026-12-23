import { computed, ref, watch, type Ref, type WritableComputedRef } from 'vue'
import { heldAccount } from '../utils/account-state'
import type { TransferJob } from '../types/api'

/** The `localStorage` key that keeps, per browser and account (`<key>:<account id>`), the import started last, so every page can say it still runs. */
export const TRANSFER_IMPORT_KEY = 'kestrel-transfer-import'

/** The `localStorage` key that keeps, per account as above, the last phase the server answered for that import, so the notice shows from the first paint after a reload. */
export const TRANSFER_PHASE_KEY = 'kestrel-transfer-import-phase'

const tracked = ref<string | null>(null)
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

const job = computed<TransferJob | null>({
  get: () => latest.value,
  set: (next) => {
    latest.value = next
    known.value = next?.phase ?? null
    store(TRANSFER_PHASE_KEY, known.value)
  },
})

const phase = computed(() => latest.value?.phase ?? known.value)

/** Drops the followed import from memory; what is stored stays with its account. */
export function clearTransferTracker(): void {
  loadedFor = null
  tracked.value = null
  latest.value = null
  known.value = null
}

function load(account: string | null): void {
  if (account === null || account === loadedFor) return
  clearTransferTracker()
  loadedFor = account
  tracked.value = readStored(TRANSFER_IMPORT_KEY)
  known.value = tracked.value === null ? null : readStored(TRANSFER_PHASE_KEY)
}

/** The import the signed-in account follows, its last known state and phase, shared by the import panel and the notice on every page. */
export function useTransferTracker(): { id: Ref<string | null>, job: WritableComputedRef<TransferJob | null>, phase: Readonly<Ref<string | null>>, track: (id: string | null) => void } {
  watch(heldAccount, load, { immediate: true, flush: 'sync' })
  function track(id: string | null) {
    tracked.value = id
    if (id === null) job.value = null
    store(TRANSFER_IMPORT_KEY, id)
  }
  return { id: tracked, job, phase, track }
}
