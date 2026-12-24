import { nextTick, ref, type Ref } from 'vue'
import { useT } from './useT'

const caughtNothing = (element: Element | null): boolean => element === null || element.matches('body, [role="dialog"]')

/**
 * The retry of a panel whose content failed to load. Once `load` succeeds, which `failed` tells, `recovered` says so for
 * a live region. The focus goes to the title of `panel` when the retry button has left with its box, or when it is still
 * on that button after a load that succeeded; somewhere else it stays.
 */
export function useLoadRetry(load: () => Promise<unknown>, failed: () => boolean, panel: Ref<{ focusTitle: () => void } | null>) {
  const { t } = useT()
  const reloading = ref(false)
  const recovered = ref('')

  async function reload(): Promise<void> {
    const button = document.activeElement
    reloading.value = true
    recovered.value = ''
    try {
      await load()
    } finally {
      reloading.value = false
    }
    const loaded = !failed()
    if (loaded) recovered.value = t('common.reloaded')
    await nextTick()
    if (caughtNothing(document.activeElement) || (loaded && document.activeElement === button)) panel.value?.focusTitle()
  }

  return { reloading, recovered, reload }
}
