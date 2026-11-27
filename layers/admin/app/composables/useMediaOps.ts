import { ref } from 'vue'
import type { BusyPort } from '../actions/types'

/** The busy flag, error that the media library's actions report through one `BusyPort`. */
export function useMediaOps() {
  const busy = ref(false)
  const error = ref<string | null>(null)
  const port: BusyPort = {
    setBusy: (on) => { busy.value = on },
    busy: () => busy.value,
    setError: (message) => { error.value = message },
  }
  return { busy, error, port }
}
