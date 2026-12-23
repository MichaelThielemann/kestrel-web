import type { Identity } from '#kestrel-admin/types/api'
import { collectLeaveItems, heldAccount, heldAccountName, markAccountChanged, startAccountLeave, type LeaveItem } from '../utils/account-state'
import { hasUnsavedChanges } from './useUnsavedGuard'
import { useReauth } from './useReauth'
import { useT } from '#kestrel-admin/composables/useT'

/** The `sessionStorage` key that carries the new account's name across the reload, for the toast that announces it. */
export const ACCOUNT_CHANGED_NOTE = 'kestrel-admin-account-changed'

export interface AccountChange {
  /** The username now signed in. */
  name: string
  /** The username the page was loaded for. */
  previous: string
  items: LeaveItem[]
  /** Whether the dialog is shown; a person who stays on the page closes it until the next write. */
  open: boolean
}

/** What follows when another account has signed in: the page keeps what it can, says what it cannot, and loads again. */
export function useAccountChange() {
  const pending = useState<AccountChange | null>('kestrel-account-change', () => null)
  const { t } = useT()

  function note(name: string): void {
    try {
      sessionStorage.setItem(ACCOUNT_CHANGED_NOTE, name)
    } catch {
      return
    }
  }

  function leave(name: string): void {
    startAccountLeave()
    note(name)
    reloadNuxtApp({ force: true })
  }

  async function items(): Promise<LeaveItem[]> {
    const found = await collectLeaveItems()
    return found.length === 0 && hasUnsavedChanges() ? [{ kind: 'lost', what: t('account.change.unsaved') }] : found
  }

  async function notice(me: Identity): Promise<void> {
    if (pending.value !== null) {
      pending.value = { ...pending.value, name: me.claims.username ?? me.id, open: true }
      return
    }
    if (heldAccount.value === null) return
    markAccountChanged(true)
    useReauth().settle(false)
    const name = me.claims.username ?? me.id
    const previous = heldAccountName.value
    const found = await items()
    if (found.length === 0) leave(name)
    else pending.value = { name, previous, items: found, open: true }
  }

  function returned(): void {
    markAccountChanged(false)
    pending.value = null
  }

  function dismiss(): void {
    if (pending.value !== null) pending.value = { ...pending.value, open: false }
  }

  async function replaceDraft(item: Extract<LeaveItem, { kind: 'older-draft' }>): Promise<void> {
    await item.replace()
    const found = await items()
    if (pending.value !== null) pending.value = { ...pending.value, items: found }
  }

  async function reload(): Promise<void> {
    const change = pending.value
    if (change === null) return
    await collectLeaveItems()
    leave(change.name)
  }

  return { pending, notice, returned, dismiss, replaceDraft, reload, clear: () => { pending.value = null } }
}
