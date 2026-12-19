import { ref, watch, type Ref } from 'vue'
import { lookUpMedia } from './useMediaPick'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'

/** File names of the given media ids, read through the media list; an id the library no longer knows (or while the answer is pending) is missing from the map. */
export function useMediaNames(ids: () => readonly string[]): Ref<ReadonlyMap<string, string>> {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const names = ref<ReadonlyMap<string, string>>(new Map())

  async function load(wanted: readonly string[]) {
    if (wanted.length === 0 || !capabilities.has('listMedia')) return
    try {
      const found = await lookUpMedia(api, capabilities.route('listMedia'), wanted)
      names.value = new Map(found.map((item) => [item.id, item.filename]))
    } catch {
      return
    }
  }

  watch(() => ids().join(','), () => { void load([...new Set(ids())]) }, { immediate: true })
  return names
}
