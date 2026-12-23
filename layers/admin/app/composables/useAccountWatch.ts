import { onMounted, onUnmounted } from 'vue'
import { ACCOUNT_CHANGED_NOTE } from './useAccountChange'
import { useAccountGuard } from './useAccountGuard'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/**
 * Asks who is signed in whenever the tab becomes visible again, and announces the new account once the page has been
 * loaded again for it.
 */
export function useAccountWatch(): void {
  const guard = useAccountGuard()
  const { t } = useT()
  const toast = useToast()

  function onVisibility(): void {
    if (document.visibilityState === 'visible') void guard.recheck()
  }

  function takeNote(): string | null {
    try {
      const name = sessionStorage.getItem(ACCOUNT_CHANGED_NOTE)
      sessionStorage.removeItem(ACCOUNT_CHANGED_NOTE)
      return name
    } catch {
      return null
    }
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
    const name = takeNote()
    if (name !== null) toast.info(t('account.change.reloaded', { name }), 12_000)
  })
  onUnmounted(() => document.removeEventListener('visibilitychange', onVisibility))
}
