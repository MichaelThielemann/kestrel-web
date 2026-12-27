import { computed, onUnmounted, ref, watch } from 'vue'
import type { MediaItem, MediaVariantCounts } from '#kestrel-admin/types/api'
import { variantChipState, variantTotal } from '../utils/variant-state'
import { useSharedVariantWatch } from './useSharedVariantWatch'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useT } from '#kestrel-admin/composables/useT'

export type CropRenderingOutcome = 'ready' | 'failed' | 'stalled'

/** Follows the variants of a freshly framed image until they are rendered, reporting the progress text to show and calling `settled` with how it ended once no variant is pending any more or the wait stalls. */
export function useCropRendering(settled: (outcome: CropRenderingOutcome) => void) {
  const { t } = useT()
  const { has } = useFeatures()
  const watcher = useSharedVariantWatch()
  const id = ref<string | null>(null)
  const answered = ref<MediaVariantCounts | null>(null)

  const active = computed(() => id.value !== null)
  const stalled = computed(() => id.value !== null && watcher.isStalled(id.value))
  const counts = computed(() => (id.value ? watcher.entryFor(id.value)?.variantCounts : undefined) ?? answered.value)
  const text = computed(() => {
    const current = counts.value
    const total = current ? variantTotal(current) : 0
    return current && total > 0
      ? t('media.upload.variantsProgress', { done: current.done, total })
      : t('mediaCrop.generating')
  })

  function finish(outcome: CropRenderingOutcome): void {
    if (id.value === null) return
    id.value = null
    answered.value = null
    settled(outcome)
  }

  function follow(item: MediaItem): boolean {
    if (!has('images') || !item.variantCounts || variantChipState(item.variantCounts, item.available) !== 'pending')
      return false
    if (id.value !== null && id.value !== item.id) watcher.release(id.value)
    id.value = item.id
    answered.value = item.variantCounts
    watcher.subscribe(item.id, { onReady: () => finish('ready'), onFailed: () => finish('failed') }, { fresh: true })
    return true
  }

  const stopStalled = watch(stalled, (isStalled) => {
    if (isStalled) finish('stalled')
  })

  function reset(): void {
    if (id.value !== null) watcher.release(id.value)
    id.value = null
    answered.value = null
  }

  onUnmounted(() => {
    stopStalled()
    reset()
  })

  return { active, text, follow, reset }
}
