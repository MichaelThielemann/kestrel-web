import { LAYER_ROUTES } from '#kestrel-core/fixed-routes'
import { useAdminApi } from './useAdminApi'
import { apiErrorCode, apiErrorMessage } from '#kestrel-core/app/utils/api-error'

export function useBootStatus() {
  const failed = useState<boolean>('kestrel-boot-failed', () => false)
  const error = useState<string | null>('kestrel-boot-error', () => null)
  const checked = useState<boolean>('kestrel-boot-checked', () => false)

  onMounted(async () => {
    if (checked.value) return
    checked.value = true
    const api = useAdminApi()
    try {
      await api(LAYER_ROUTES.ready)
    } catch (e) {
      if (apiErrorCode(e) === 'failed') {
        failed.value = true
        error.value = apiErrorMessage(e)
      }
    }
  })

  return { failed, error }
}
