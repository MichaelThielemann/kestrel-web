import { onUnmounted, watch } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { useSharedVariantWatch } from './useSharedVariantWatch'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'

/** Follows the given media items while their variants render and calls `settled` with an item's id once none is pending any more, so a holder can read the item again. An answer without variant counts (no `images` feature, or a field grant that cuts them) is not followed. */
export function useMediaSettle(items: () => readonly (MediaItem | null)[], settled: (id: string) => void) {
  const watcher = useSharedVariantWatch()
  const { has } = useFeatures()
  const stop = watch(
    items,
    (list) => {
      if (!has('images')) return
      for (const item of list) {
        if (!item || !item.variantCounts || (item.variantCounts.pending === 0 && item.available !== false)) continue
        const id = item.id
        watcher.subscribe(id, { onReady: () => settled(id), onFailed: () => settled(id) })
      }
    },
    { immediate: true },
  )
  onUnmounted(stop)
}
