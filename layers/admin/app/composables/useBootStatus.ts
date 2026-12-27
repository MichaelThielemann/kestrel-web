import { LAYER_ROUTES } from '#kestrel-core/fixed-routes'
import { useAdminApi } from './useAdminApi'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import { unwordedAnswer } from '../utils/api-failure'
import type { DisplayText, FailureParts } from '../utils/display-text'
import { useT } from './useT'

const withoutFix = ({ fix: _, ...said }: FailureParts): FailureParts => said

export function useBootStatus() {
  const failed = useState<boolean>('kestrel-boot-failed', () => false)
  const answer = useState<string | null>('kestrel-boot-error', () => null)
  const checked = useState<boolean>('kestrel-boot-checked', () => false)
  const { t } = useT()
  const error = computed<DisplayText | null>(() =>
    answer.value === null ? null : withoutFix(unwordedAnswer(t, answer.value, t('bootFailure.notReady'))),
  )

  onMounted(async () => {
    if (checked.value) return
    checked.value = true
    const api = useAdminApi()
    try {
      await api(LAYER_ROUTES.ready)
    } catch (e) {
      if (apiErrorCode(e) === 'failed') {
        answer.value = toApiError(e).message
        failed.value = true
      }
    }
  })

  return { failed, error }
}
