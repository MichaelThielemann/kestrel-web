import { onMounted, onUnmounted } from 'vue'
import { useAccountGuard } from './useAccountGuard'

/** Asks who is signed in whenever the tab becomes visible or its window gets the focus again. */
export function useAccountWatch(): void {
  const guard = useAccountGuard()

  function onVisible(): void {
    if (document.visibilityState === 'visible') void guard.recheck()
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisible, { passive: true })
    window.addEventListener('focus', onVisible, { passive: true })
  })
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('focus', onVisible)
  })
}
