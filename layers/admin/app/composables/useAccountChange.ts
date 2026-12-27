import type { Identity } from '#kestrel-admin/types/api'
import {
  collectLeaveItems,
  heldAccount,
  heldAccountName,
  isAccountChanged,
  markAccountChanged,
  startAccountLeave,
  type LeaveItem,
} from '../utils/account-state'
import { hasUnsavedChanges } from './useUnsavedGuard'
import { useReauth } from './useReauth'
import { useT } from '#kestrel-admin/composables/useT'
import { visibleName } from '#kestrel-admin/utils/corrections'

export interface AccountChange {
  /** The username now signed in. */
  name: string
  /** The username the page was loaded for. */
  previous: string
  items: LeaveItem[]
  /** Whether the dialog is shown; a person who stays on the page closes it until the next write. */
  open: boolean
}

export interface AccountNotice {
  /** A request nobody made by hand: it opens the dialog for a change not yet announced, never again. */
  quiet?: boolean
}

/** What follows when another account has signed in: the page keeps what it can and says what a reload loses. */
export function useAccountChange() {
  const pending = useState<AccountChange | null>('kestrel-account-change', () => null)
  const { t } = useT()

  function leave(): void {
    startAccountLeave()
    reloadNuxtApp({ force: true })
  }

  async function items(): Promise<LeaveItem[]> {
    const collected = await collectLeaveItems()
    const found = collected.filter(
      (item, index) =>
        item.kind !== 'lost' ||
        item.text !== undefined ||
        collected.findIndex((other) => other.kind === 'lost' && other.what === item.what) === index,
    )
    return found.length === 0 && hasUnsavedChanges() ? [{ kind: 'lost', what: t('account.change.unsaved') }] : found
  }

  async function notice(me: Identity, { quiet = false }: AccountNotice = {}): Promise<void> {
    const known = pending.value
    if (known !== null && (quiet || known.open)) return
    if (heldAccount.value === null) return
    markAccountChanged(true)
    useReauth().settle(false)
    const found = await items()
    if (!isAccountChanged() || (quiet && pending.value !== null)) return
    pending.value = {
      name: visibleName(me.claims.username ?? me.id),
      previous: visibleName(heldAccountName.value),
      items: found,
      open: true,
    }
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
    if (pending.value === null) return
    await collectLeaveItems()
    leave()
  }

  return {
    pending,
    notice,
    returned,
    dismiss,
    replaceDraft,
    reload,
    clear: () => {
      pending.value = null
    },
  }
}
