import { nextTick, ref, type Ref } from 'vue'
import { useT } from './useT'

/**
 * The retry of a panel whose content failed to load. Once `load` succeeds, which `failed` tells, `recovered` says so for
 * a live region and the focus goes to the title of `panel`, because the retry button leaves with its box.
 */
export function useLoadRetry(load: () => Promise<unknown>, failed: () => boolean, panel: Ref<{ focusTitle: () => void } | null>) {
  const { t } = useT()
  const reloading = ref(false)
  const recovered = ref('')

  async function reload(): Promise<void> {
    reloading.value = true
    recovered.value = ''
    await load()
    reloading.value = false
    if (failed()) return
    recovered.value = t('common.reloaded')
    await nextTick()
    panel.value?.focusTitle()
  }

  return { reloading, recovered, reload }
}
