import { ApiError, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { Identity } from '#kestrel-admin/types/api'
import { heldAccount, isAccountChanged, isAccountSuspected, publishAccount, publishedAccount, suspectAccount } from '../utils/account-state'
import { useAccountChange } from './useAccountChange'
import { useSessionProbe } from './useAuth'
import { useT } from '#kestrel-admin/composables/useT'

/** The header that marks a request as no activity for the server's idle limit. */
export const BACKGROUND_HEADER = 'x-kestrel-background'

export function useAccountGuard() {
  const site = useRuntimeConfig().app.baseURL
  const probe = useSessionProbe()
  const change = useAccountChange()
  const { t } = useT()

  const refusal = (key: 'account.write.changed' | 'account.write.signedOut' | 'account.write.unchecked', code: string) => new ApiError(400, t(key), code)
  const changedRefusal = () => refusal('account.write.changed', 'ACCOUNT_CHANGED')

  async function ask(): Promise<Identity | null> {
    try {
      const me = await probe.me({ [BACKGROUND_HEADER]: '1' })
      publishAccount(site, me.id)
      return me
    } catch (e) {
      if (apiErrorStatus(e) === 401) return null
      throw refusal('account.write.unchecked', 'ACCOUNT_UNCHECKED')
    }
  }

  async function compare(me: Identity | null): Promise<void> {
    if (me === null || heldAccount.value === null) return
    if (me.id === heldAccount.value) {
      suspectAccount(false)
      if (isAccountChanged()) change.returned()
      return
    }
    await change.notice(me)
    throw changedRefusal()
  }

  async function refuseOther(): Promise<void> {
    const me = await ask().catch(() => null)
    if (me !== null) await compare(me)
    throw changedRefusal()
  }

  function check(): Promise<void> | null {
    const held = heldAccount.value
    if (held === null) return null
    const published = publishedAccount(site)
    if (published === '') return Promise.reject(refusal('account.write.signedOut', 'SIGNED_OUT'))
    if (published !== undefined && published !== held) return refuseOther()
    if (published === held && !isAccountSuspected() && !isAccountChanged()) return null
    return ask().then(compare)
  }

  async function recheck(): Promise<void> {
    if (heldAccount.value === null) return
    try {
      await compare(await ask())
    } catch {
      return
    }
  }

  return { check, recheck }
}
