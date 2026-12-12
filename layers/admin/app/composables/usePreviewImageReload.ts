import { onUnmounted } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { variantChipState } from '../utils/variant-state'
import { onMediaFramed } from './useMediaChanges'
import { useVariantWatch } from './useVariantWatch'

/**
 * Reloads the preview once an image the previewed page uses has its variants rendered after a saved focus or crop.
 * `uses` answers whether the page holds the image; any other image never reloads it. While variants are pending
 * nothing happens; a failed render reloads as well, since the sizes that did render are new. A stalled wait does not.
 */
export function usePreviewImageReload(uses: (id: string) => boolean, reload: () => void) {
  const watcher = useVariantWatch()
  const followed = new Set<string>()

  function settle(id: string): void {
    followed.delete(id)
    if (uses(id)) reload()
  }

  function onFramed(item: MediaItem): void {
    if (!uses(item.id)) return
    if (!item.variantCounts || variantChipState(item.variantCounts, item.available) !== 'pending') {
      reload()
      return
    }
    followed.add(item.id)
    watcher.results.value.delete(item.id)
    watcher.track(item.id, { onReady: () => settle(item.id), onFailed: () => settle(item.id) })
  }

  const stop = onMediaFramed(onFramed)

  onUnmounted(() => {
    stop()
    for (const id of followed) watcher.release(id)
    followed.clear()
  })
}
