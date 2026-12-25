import { computed, onUnmounted, ref, watch, type ComputedRef, type Ref } from 'vue'
import { countMessage } from '../utils/count-message'
import { useSettledText } from '#kestrel-admin/composables/useSettledText'
import { useT } from '#kestrel-admin/composables/useT'

interface ListStatusOptions {
  selected: ReadonlySet<string>
  clear: () => void
  shows: (Ref | (() => unknown))[]
  listed: () => string
  busy: () => string | undefined
}

/**
 * What a collection list tells screen readers: what runs (`busy`), how many entries are selected, else how many it
 * lists (`listed`). A change of what decides on the listed entries (`shows`, without page and order) clears the
 * selection, as a selected entry may be out of sight then, and says so until `listed` is said anew.
 */
export function useListStatus(opts: ListStatusOptions): ComputedRef<string> {
  const { t } = useT()
  const listed = useSettledText(opts.listed)
  const dropped = ref(false)
  const stopShown = watch(opts.shows, () => {
    if (opts.selected.size === 0) return
    opts.clear()
    dropped.value = true
  })
  const stopSaid = watch([listed, () => opts.selected.size > 0], ([text, some], [before]) => {
    if (some || text !== before) dropped.value = false
  })
  onUnmounted(() => {
    stopShown()
    stopSaid()
  })
  return computed(() => {
    const running = opts.busy()
    if (running !== undefined) return running
    if (opts.selected.size > 0) return countMessage(t, 'selection.count', opts.selected.size)
    return dropped.value ? t('media.selection.cleared') : listed.value
  })
}
