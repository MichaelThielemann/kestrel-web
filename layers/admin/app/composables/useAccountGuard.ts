import { ApiError, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { Identity } from '#kestrel-admin/types/api'
import { heldAccount, isAccountChanged, isAccountSuspected, publishAccount, publishedAccount, suspectAccount } from '../utils/account-state'
import { useAccountChange, type AccountNotice } from './useAccountChange'
import { useSessionProbe } from './useAuth'
import { useT } from '#kestrel-admin/composables/useT'

/** The header that marks a request as no activity for the server's idle limit. */
export const BACKGROUND_HEADER = 'x-kestrel-background'

export function useAccountGuard() {
  const site = useRuntimeConfig().app.baseURL
  const probe = useSessionProbe()
  const change = useAccountChange()
  const { t } = useT()

  const refusal = (key: 'account.write.signedOut' | 'account.write.unchecked', code: string) => new ApiError(400, t(key), code)
  function changedRefusal(): ApiError {
    const items = change.pending.value?.items ?? []
    const said = [
      t('account.write.changed'),
      ...(items.some((item) => item.kind === 'kept') ? [t('account.write.kept')] : []),
      ...(items.some((item) => item.kind !== 'kept' && !(item.kind === 'upload' && item.done?.())) ? [t('account.write.lost')] : []),
    ]
    return new ApiError(400, said.join(' '), 'ACCOUNT_CHANGED')
  }

  async function ask(): Promise<Identity | null> {
    const before = publishedAccount(site)
    try {
      const me = await probe.me({ [BACKGROUND_HEADER]: '1' })
      if (publishedAccount(site) === before) publishAccount(site, me.id)
      return me
    } catch (e) {
      if (apiErrorStatus(e) === 401) return null
      throw refusal('account.write.unchecked', 'ACCOUNT_UNCHECKED')
    }
  }

  async function compare(me: Identity, notice: AccountNotice): Promise<void> {
    if (heldAccount.value === null) return
    if (me.id === heldAccount.value) {
      suspectAccount(false)
      if (isAccountChanged()) change.returned()
      return
    }
    await change.notice(me, notice)
    throw changedRefusal()
  }

  async function decide(notice: AccountNotice): Promise<void> {
    const before = publishedAccount(site)
    const me = await ask()
    const now = publishedAccount(site)
    if (me === null) {
      if (now !== undefined && now !== heldAccount.value) throw refusal('account.write.signedOut', 'SIGNED_OUT')
      return
    }
    await compare(me, notice)
    if (now !== before && now !== undefined && now !== heldAccount.value) await decide(notice)
  }

  function check(quiet = false): Promise<void> | null {
    const held = heldAccount.value
    if (held === null) return null
    if (publishedAccount(site) === held && !isAccountSuspected() && !isAccountChanged()) return null
    return decide({ quiet })
  }

  async function recheck(): Promise<void> {
    if (heldAccount.value === null) return
    suspectAccount()
    try {
      const me = await ask()
      if (me !== null) await compare(me, { quiet: true })
    } catch {
      return
    }
  }

  return { check, recheck }
}
