import type { DisplayText } from '../utils/display-text'
import { LAYER_ROUTES } from '#kestrel-core/fixed-routes'
import { apiErrorDisplay } from '../utils/api-failure'
import { useAdminApi } from './useAdminApi'
import { useT } from '#kestrel-admin/composables/useT'

export interface UploadLimitState {
  maxUploadBytes: number | null
  fetched: boolean
  limitError: DisplayText | null
}

export type LimitFetchOutcome = { ok: true; maxUploadBytes: number | null } | { ok: false; message: DisplayText }

export function nextLimitState(previous: UploadLimitState, outcome: LimitFetchOutcome): UploadLimitState {
  if (outcome.ok) return { maxUploadBytes: outcome.maxUploadBytes, fetched: true, limitError: null }
  return { ...previous, limitError: outcome.message }
}

export function useUploadLimit() {
  const api = useAdminApi()
  const { t } = useT()
  const maxUploadBytes = useState<number | null>('kestrel-upload-limit', () => null)
  const maxPixels = useState<number | null>('kestrel-upload-limit-pixels', () => null)
  const fetched = useState<boolean>('kestrel-upload-limit-fetched', () => false)
  const limitError = useState<DisplayText | null>('kestrel-upload-limit-error', () => null)

  async function ensure() {
    if (fetched.value) return
    let outcome: LimitFetchOutcome
    try {
      const r = await api<{ maxUploadBytes: number | null; maxUploadPixels?: number | null }>(LAYER_ROUTES.limits)
      maxPixels.value = r.maxUploadPixels ?? null
      outcome = { ok: true, maxUploadBytes: r.maxUploadBytes }
    } catch (e) {
      outcome = { ok: false, message: apiErrorDisplay(t, e, t('media.limitLoadError')) }
    }
    const next = nextLimitState(
      { maxUploadBytes: maxUploadBytes.value, fetched: fetched.value, limitError: limitError.value },
      outcome,
    )
    maxUploadBytes.value = next.maxUploadBytes
    fetched.value = next.fetched
    limitError.value = next.limitError
  }

  return { maxUploadBytes, maxPixels, limitError, ensure }
}
