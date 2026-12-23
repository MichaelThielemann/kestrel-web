import { ACCOUNT_HEADER, BACKGROUND_HEADER, OTHER_ACCOUNT_REASON, accountHeaderValue } from '@michaelthielemann/kestrel-contracts/helpers/session-headers'
import { ApiError, apiErrorStatus, toApiError } from '#kestrel-core/app/utils/api-error'
import type { Identity } from '#kestrel-admin/types/api'
import { heldAccount, isAccountChanged, isAccountSuspected, publishAccount, publishedAccount, suspectAccount } from '../utils/account-state'
import { useAccountChange, type AccountNotice } from './useAccountChange'
import { useSessionProbe } from '../utils/reauth'
import { SYSTEM_MANAGER } from '../utils/api-failure'
import { seesServerDetail } from '../utils/reason-text'
import { useT } from '#kestrel-admin/composables/useT'

type Send<T> = (headers: Record<string, string>) => Promise<T>

/** Sends a request for the account the page held when this was taken: not at all once the page holds another, and once more when the server refuses it although the account is confirmed. */
export type AsAccount = <T>(send: Send<T>) => Promise<T>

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
    const account = heldAccount.value
    if (account === null) return null
    if (publishedAccount(site) === account && !isAccountSuspected() && !isAccountChanged()) return null
    return decide({ quiet })
  }

  const held = (): ApiError | null => (isAccountChanged() ? changedRefusal() : null)

  async function confirm(quiet: boolean): Promise<void> {
    const me = await ask()
    if (me === null) throw refusal('account.write.signedOut', 'SIGNED_OUT')
    await compare(me, { quiet })
  }

  function replaced(): ApiError {
    return heldAccount.value === null ? refusal('account.write.signedOut', 'SIGNED_OUT') : new ApiError(400, t('account.write.changed'), 'ACCOUNT_STALE')
  }

  function refused(): ApiError {
    return new ApiError(400, t('account.write.refused'), 'ACCOUNT_REFUSED', false, undefined, undefined, seesServerDetail() ? { reason: SYSTEM_MANAGER } : undefined)
  }

  async function sendAs<T>(account: string | null, send: Send<T>, quiet: boolean, repeated: boolean): Promise<T> {
    if (account !== null && heldAccount.value !== account) throw replaced()
    try {
      return await send(account === null ? {} : { [ACCOUNT_HEADER]: accountHeaderValue(account) })
    } catch (e) {
      const error = toApiError(e)
      if (error.status !== 409 || error.details?.reason !== OTHER_ACCOUNT_REASON) throw e
      await confirm(quiet)
      if (repeated) throw refused()
      return sendAs(account, send, quiet, true)
    }
  }

  function forAccount(quiet = false): AsAccount {
    const account = heldAccount.value
    return <T>(send: Send<T>) => sendAs(account, send, quiet, false)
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

  return { check, recheck, held, forAccount }
}
