import { LAYER_ROUTES } from '#kestrel-core/fixed-routes'
import { DEFAULT_MIN_PASSWORD_LENGTH } from '../utils/password-length'
import { useAdminApi } from './useAdminApi'

/** The shortest password the server accepts; {@link DEFAULT_MIN_PASSWORD_LENGTH} until `/api/limits` has answered with a number. */
export function useMinPasswordLength() {
  const api = useAdminApi()
  const minPasswordLength = useState<number>('kestrel-min-password-length', () => DEFAULT_MIN_PASSWORD_LENGTH)
  const fetched = useState<boolean>('kestrel-min-password-length-fetched', () => false)

  async function ensure(): Promise<void> {
    if (fetched.value) return
    try {
      const answer = await api<{ minPasswordLength?: unknown }>(LAYER_ROUTES.limits)
      const value = answer.minPasswordLength
      if (typeof value === 'number' && Number.isInteger(value) && value > 0) minPasswordLength.value = value
      fetched.value = true
    }
    catch {
      minPasswordLength.value = DEFAULT_MIN_PASSWORD_LENGTH
    }
  }

  return { minPasswordLength, ensure }
}
