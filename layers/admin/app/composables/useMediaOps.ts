import { ref } from 'vue'
import type { BusyPort } from '../actions/types'
import type { DisplayText } from '../utils/display-text'

/** The busy flag, error that the media library's actions report through one `BusyPort`. */
export function useMediaOps() {
  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const errorTone = ref<'warning' | null>(null)
  const port: BusyPort = {
    setBusy: (on) => {
      busy.value = on
    },
    busy: () => busy.value,
    setError: (message, tone) => {
      error.value = message
      errorTone.value = message === null ? null : (tone ?? null)
    },
  }
  return { busy, error, errorTone, port }
}
