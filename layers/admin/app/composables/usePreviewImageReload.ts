import { onUnmounted } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { variantChipState } from '../utils/variant-state'
import { onMediaFramed } from './useMediaChanges'
import { useSharedVariantWatch } from './useSharedVariantWatch'

/**
 * Reloads the preview once an image the previewed page uses has its variants rendered after a saved focus or crop.
 * `uses` answers whether the page holds the image; any other image never reloads it. While variants are pending
 * nothing happens; a failed render reloads as well, since the sizes that did render are new. A stalled wait does not.
 */
export function usePreviewImageReload(uses: (id: string) => boolean, reload: () => void) {
  const watcher = useSharedVariantWatch()

  function settle(id: string): void {
    watcher.release(id)
    if (uses(id)) reload()
  }

  function onFramed(item: MediaItem): void {
    if (!uses(item.id)) return
    if (!item.variantCounts || variantChipState(item.variantCounts, item.available) !== 'pending') {
      reload()
      return
    }
    watcher.subscribe(item.id, { onReady: () => settle(item.id), onFailed: () => settle(item.id) }, { fresh: true })
  }

  const stop = onMediaFramed(onFramed)
  onUnmounted(stop)
}
