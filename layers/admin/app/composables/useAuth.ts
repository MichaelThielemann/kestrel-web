import type { Ref } from 'vue'
import { holdAccount, isAccountChanged, isOtherAccount, publishAccount, publishedAccount } from '../utils/account-state'
import { useAccountChange } from './useAccountChange'
import { useAccountGuard, type AsAccount } from './useAccountGuard'
import { useAccountReset } from './useAccountReset'
import { ADMIN_BOOTSTRAP_ROUTES, ADMIN_OPTIONAL_BOOTSTRAP_ROUTES } from '#kestrel-core/fixed-routes'
import type { Identity, LoginResponse } from '#kestrel-admin/types/api'
import type { ApiRequestOptions, ToastPort, Translate } from '../actions/types'
import { toastFailure } from '../actions/steps/notify'
import type { ApiRoute } from '../utils/capabilities'
import { apiErrorCode, apiErrorStatus, toApiError } from '#kestrel-core/app/utils/api-error'
import { answeredMessage, failureDisplay, outcomeWords } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { useApi } from '#kestrel-core/app/composables/useApi'
import { useCapabilities } from './useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

interface AuthState {
  identity: Identity | null
  checked: boolean
  error: DisplayText | null
}

const SIGN_OUT_REFUSALS: ReadonlySet<string> = new Set([
  'ACCOUNT_CHANGED',
  'ACCOUNT_UNCHECKED',
  'ACCOUNT_REFUSED',
  'ACCOUNT_STALE',
])

export interface LogoutDeps {
  call: () => Promise<unknown>
  reset: () => void
  navigate: (to: string) => unknown
  /** Whether the failed call leaves the page signed in: nothing is reset then. */
  stays?: (error: unknown) => boolean
  toast: Pick<ToastPort, 'error'>
  t: Translate
}

export async function logoutAndReset(deps: LogoutDeps): Promise<void> {
  let failure: { error: unknown } | null = null
  try {
    await deps.call()
  } catch (e) {
    if (deps.stays?.(e) === true) return
    failure = { error: e }
  }
  deps.reset()
  if (failure !== null) {
    console.error('logout request failed', failure.error)
    toastFailure(deps, deps.t('toast.logoutFailed'), {
      ...toApiError(failure.error),
      outcome: outcomeWords(deps.t, 'signOut'),
    })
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
  const failure = toApiError(error)
  const lead = failure.reached ? t('bootFailure.sessionCheckFailed') : t('login.backendUnreachable')
  return { identity: null, checked: true, error: failureDisplay(t, lead, failure) }
}

/** Whether a sign-out is under way: true from its start until the next sign-in, so nothing leaves records behind it. */
export function useSigningOut(): Ref<boolean> {
  return useState<boolean>('kestrel-signing-out', () => false)
}

export function useAuth() {
  const state = useState<AuthState>('kestrel-auth', () => ({ identity: null, checked: false, error: null }))
  const signingOut = useSigningOut()
  const rawApi = useApi()
  const api = <T>(route: ApiRoute, options?: ApiRequestOptions): Promise<T> =>
    rawApi<T>(route.path, { ...options, method: route.method })
  const asAccount = <T>(as: AsAccount, route: ApiRoute, options?: ApiRequestOptions): Promise<T> =>
    as((account) => rawApi<T>(route.path, { ...options, method: route.method, headers: account }))
  const { t } = useT()
  const toast = useToast()
  const schema = useSchema()
  const resetAccount = useAccountReset()
  const change = useAccountChange()
  const guard = useAccountGuard()
  const site = useRuntimeConfig().app.baseURL
  const capabilities = useCapabilities()

  async function checkSession() {
    try {
      const stored = publishedAccount(site)
      const me = await api<Identity>(ADMIN_BOOTSTRAP_ROUTES.me)
      if (publishedAccount(site) === stored) publishAccount(site, me.id)
      if (isOtherAccount(me.id)) {
        await change.notice(me)
        return false
      }
      if (isAccountChanged()) change.returned()
      holdAccount(me.id, me.claims.username ?? me.id)
      state.value = { identity: me, checked: true, error: null }
      signingOut.value = false
    } catch (e) {
      state.value = sessionStateFor(e, t)
    }
    return state.value.identity !== null
  }

  async function ensureSession() {
    if (!state.value.checked) await checkSession()
    return state.value.identity !== null
  }

  async function login(username: string, password: string, code?: string) {
    resetAccount()
    const r = await api<SignInResponse>(ADMIN_BOOTSTRAP_ROUTES.login, {
      body: code === undefined ? { username, password } : { username, password, code },
    })
    holdAccount(r.identity.id, r.identity.claims.username ?? r.identity.id)
    publishAccount(site, r.identity.id)
    state.value = { identity: r.identity, checked: true, error: null }
    signingOut.value = false
    return r
  }

  function startSecondFactorSetup(username: string, password: string, enrollmentCode?: string) {
    return api<SecondFactorSetup>(ADMIN_OPTIONAL_BOOTSTRAP_ROUTES.setupSecondFactor, {
      body: enrollmentCode === undefined ? { username, password } : { username, password, enrollmentCode },
    })
  }

  function reset() {
    state.value = { identity: null, checked: true, error: null }
    resetAccount()
  }

  async function logout({ beforeLeaving }: { beforeLeaving?: () => void } = {}) {
    const account = guard.forAccount()
    try {
      await guard.check()
    } catch (e) {
      const code = apiErrorCode(e)
      if (code === 'ACCOUNT_CHANGED') return
      if (code === 'ACCOUNT_UNCHECKED') {
        const failure = toApiError(e)
        toastFailure({ toast, t }, answeredMessage(t, failure, t('toast.logoutFailed')), {
          ...failure,
          outcome: outcomeWords(t, 'signOut'),
        })
        return
      }
    }
    signingOut.value = true
    await logoutAndReset({
      call: async () => {
        try {
          await asAccount(account, ADMIN_BOOTSTRAP_ROUTES.logout)
        } catch (e) {
          if (apiErrorCode(e) !== 'SIGNED_OUT') throw e
        }
        publishAccount(site, '')
      },
      reset,
      navigate: (to) => {
        beforeLeaving?.()
        return navigateTo(to)
      },
      stays: (e) => {
        const code = apiErrorCode(e) ?? ''
        if (!SIGN_OUT_REFUSALS.has(code)) return false
        signingOut.value = false
        if (code !== 'ACCOUNT_CHANGED')
          toastFailure({ toast, t }, answeredMessage(t, toApiError(e), t('toast.logoutFailed')), {
            ...toApiError(e),
            outcome: outcomeWords(t, 'signOut'),
          })
        return true
      },
      toast,
      t,
    })
  }

  async function refreshAccess() {
    await checkSession()
    await schema.refresh()
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    const account = guard.forAccount()
    await guard.check()
    await asAccount(account, capabilities.route('changePassword'), { body: { currentPassword, newPassword } })
  }

  return {
    identity: computed(() => state.value.identity),
    authenticated: computed(() => state.value.identity !== null),
    username: computed(() => state.value.identity?.claims.username ?? ''),
    error: computed(() => state.value.error),
    checkSession,
    ensureSession,
    login,
    startSecondFactorSetup,
    logout,
    reset,
    refreshAccess,
    changePassword,
  }
}
