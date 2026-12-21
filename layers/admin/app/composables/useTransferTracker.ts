import { computed, ref, type Ref, type WritableComputedRef } from 'vue'
import type { TransferJob } from '../types/api'

/** The `localStorage` key that keeps, per browser, the import this admin started last, so every page can say it still runs. */
export const TRANSFER_IMPORT_KEY = 'kestrel-transfer-import'

/** The `localStorage` key that keeps the last phase the server answered for that import, so the notice shows from the first paint after a reload. */
export const TRANSFER_PHASE_KEY = 'kestrel-transfer-import-phase'

const tracked = ref<string | null>(null)
const latest = ref<TransferJob | null>(null)
const known = ref<string | null>(null)
let loaded = false

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function store(key: string, value: string | null) {
  if (!import.meta.client) return
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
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

/** The import this browser follows, its last known state and phase, shared by the import panel and the notice on every page. */
export function useTransferTracker(): { id: Ref<string | null>, job: WritableComputedRef<TransferJob | null>, phase: Readonly<Ref<string | null>>, track: (id: string | null) => void } {
  if (!loaded && import.meta.client) {
    loaded = true
    tracked.value = readStored(TRANSFER_IMPORT_KEY)
    known.value = tracked.value === null ? null : readStored(TRANSFER_PHASE_KEY)
  }
  function track(id: string | null) {
    tracked.value = id
    if (id === null) job.value = null
    store(TRANSFER_IMPORT_KEY, id)
  }
  return { id: tracked, job, phase, track }
}
