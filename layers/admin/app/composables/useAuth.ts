import type { Ref } from 'vue'
import { holdAccount, isLeavingForAccount, isOtherAccount, startAccountLeave } from '../utils/account-state'
import { useAccountReset } from './useAccountReset'
import { ADMIN_BOOTSTRAP_ROUTES, ADMIN_OPTIONAL_BOOTSTRAP_ROUTES } from '#kestrel-core/fixed-routes'
import type { Identity, LoginResponse } from '#kestrel-admin/types/api'
import type { ApiRequestOptions, ToastPort, Translate } from '../actions/types'
import { toastFailure } from '../actions/steps/notify'
import type { ApiRoute } from '../utils/capabilities'
import { apiErrorStatus, toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '../utils/api-failure'
import { useApi } from '#kestrel-core/app/composables/useApi'
import { useCapabilities } from './useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

interface AuthState {
  identity: Identity | null
  checked: boolean
  error: string | null
}

export interface LogoutDeps {
  call: () => Promise<unknown>
  reset: () => void
  navigate: (to: string) => unknown
  toast: Pick<ToastPort, 'error'>
  t: Translate
}

export async function logoutAndReset(deps: LogoutDeps): Promise<void> {
  let failure: { error: unknown } | null = null
  try {
    await deps.call()
  } catch (e) {
    failure = { error: e }
  }
  deps.reset()
  if (failure !== null) {
    console.error('logout request failed', failure.error)
    toastFailure(deps, deps.t('toast.logoutFailed'), toApiError(failure.error))
  }
  await deps.navigate('/admin/login')
}

export type SignInResponse = LoginResponse & { recoveryCodes?: string[] }

export interface SecondFactorSetup {
  secret: string
  uri: string
}

export function sessionStateFor(error: unknown, t: Translate): AuthState {
  if (apiErrorStatus(error) === 401) return { identity: null, checked: true, error: null }
  return { identity: null, checked: true, error: apiErrorText(t, error, t('bootFailure.sessionCheckFailed')) }
}

/** Whether a sign-out is under way: true from its start until the next sign-in, so nothing leaves records behind it. */
export function useSigningOut(): Ref<boolean> {
  return useState<boolean>('kestrel-signing-out', () => false)
}

export function useAuth() {
  const state = useState<AuthState>('kestrel-auth', () => ({ identity: null, checked: false, error: null }))
  const signingOut = useSigningOut()
  const rawApi = useApi()
  const api = <T,>(route: ApiRoute, options?: ApiRequestOptions): Promise<T> => rawApi<T>(route.path, { ...options, method: route.method })
  const { t } = useT()
  const toast = useToast()
  const schema = useSchema()
  const resetAccount = useAccountReset()
  const capabilities = useCapabilities()

  async function checkSession() {
    try {
      const me = await api<Identity>(ADMIN_BOOTSTRAP_ROUTES.me)
      if (isLeavingForAccount()) return false
      if (isOtherAccount(me.id)) {
        await leaveForAccount()
        return false
      }
      holdAccount(me.id)
      state.value = { identity: me, checked: true, error: null }
      signingOut.value = false
    } catch (e) {
      state.value = sessionStateFor(e, t)
    }
    return state.value.identity !== null
  }

  async function leaveForAccount() {
    const kept = startAccountLeave()
    resetAccount()
    await kept
    reloadNuxtApp({ force: true })
  }

  async function leaveIfAccountChanged() {
    try {
      const me = await api<Identity>(ADMIN_BOOTSTRAP_ROUTES.me)
      if (isOtherAccount(me.id)) await leaveForAccount()
    } catch {
      return
    }
  }

  async function ensureSession() {
    if (!state.value.checked) await checkSession()
    return state.value.identity !== null
  }

  async function login(username: string, password: string, code?: string) {
    resetAccount()
    const r = await api<SignInResponse>(ADMIN_BOOTSTRAP_ROUTES.login, { body: code === undefined ? { username, password } : { username, password, code } })
    holdAccount(r.identity.id)
    state.value = { identity: r.identity, checked: true, error: null }
    signingOut.value = false
    return r
  }

  function startSecondFactorSetup(username: string, password: string, enrollmentCode?: string) {
    return api<SecondFactorSetup>(ADMIN_OPTIONAL_BOOTSTRAP_ROUTES.setupSecondFactor, { body: enrollmentCode === undefined ? { username, password } : { username, password, enrollmentCode } })
  }

  function reset() {
    state.value = { identity: null, checked: true, error: null }
    resetAccount()
  }

  async function logout() {
    signingOut.value = true
    await logoutAndReset({
      call: () => api(ADMIN_BOOTSTRAP_ROUTES.logout),
      reset,
      navigate: (to) => navigateTo(to),
      toast,
      t,
    })
  }

  async function refreshAccess() {
    await checkSession()
    await schema.refresh()
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    await api(capabilities.route('changePassword'), { body: { currentPassword, newPassword } })
  }

  return {
    identity: computed(() => state.value.identity),
    authenticated: computed(() => state.value.identity !== null),
    username: computed(() => state.value.identity?.claims.username ?? ''),
    error: computed(() => state.value.error),
    checkSession,
    leaveIfAccountChanged,
    ensureSession,
    login,
    startSecondFactorSetup,
    logout,
    reset,
    refreshAccess,
    changePassword,
  }
}
