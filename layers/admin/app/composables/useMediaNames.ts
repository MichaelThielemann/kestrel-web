import { ref, watch, type Ref } from 'vue'
import { lookUpMedia } from './useMediaPick'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'

export type MediaNamesStatus = 'loading' | 'ready' | 'unavailable'

/** File names of the given media ids, read through the media list. `status` is `loading` until the first answer, `ready` once the library answered (an id missing from `names` is not in the library), and `unavailable` when the role cannot list media or the lookup failed. Only the latest request's answer is kept. */
export function useMediaNames(ids: () => readonly string[]): { names: Ref<ReadonlyMap<string, string>>; status: Ref<MediaNamesStatus> } {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const names = ref<ReadonlyMap<string, string>>(new Map())
  const status = ref<MediaNamesStatus>(capabilities.has('listMedia') ? 'loading' : 'unavailable')
  let latest = 0

  async function load(wanted: readonly string[]) {
    const request = ++latest
    if (!capabilities.has('listMedia')) { status.value = 'unavailable'; return }
    if (wanted.length === 0) { names.value = new Map(); status.value = 'ready'; return }
    try {
      const found = await lookUpMedia(api, capabilities.route('listMedia'), wanted)
      if (request !== latest) return
      names.value = new Map(found.map((item) => [item.id, item.filename]))
      status.value = 'ready'
    } catch {
      if (request !== latest) return
      status.value = 'unavailable'
    }
  }

  watch(() => ids().join(','), () => { void load([...new Set(ids())]) }, { immediate: true })
  return { names, status }
}
