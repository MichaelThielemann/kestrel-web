import { ref, type Ref } from 'vue'
import type { TransferJob } from '../utils/transfer'

/** The `localStorage` key that keeps, per browser, the import this admin started last, so every page can say it still runs. */
export const TRANSFER_IMPORT_KEY = 'kestrel-transfer-import'

const tracked = ref<string | null>(null)
const latest = ref<TransferJob | null>(null)
let loaded = false

function readStored(): string | null {
  try {
    return localStorage.getItem(TRANSFER_IMPORT_KEY)
  } catch {
    return null
  }
}

/** The import this browser follows and its last known state, shared by the import panel and the notice on every page. */
export function useTransferTracker(): { id: Ref<string | null>, job: Ref<TransferJob | null>, track: (id: string | null) => void } {
  if (!loaded && import.meta.client) {
    loaded = true
    tracked.value = readStored()
  }
  function track(id: string | null) {
    tracked.value = id
    if (id === null) latest.value = null
    if (!import.meta.client) return
    try {
      if (id === null) localStorage.removeItem(TRANSFER_IMPORT_KEY)
      else localStorage.setItem(TRANSFER_IMPORT_KEY, id)
    } catch {
      return
    }
  }
  return { id: tracked, job: latest, track }
}
