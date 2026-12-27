import { ref, watch, type Ref } from 'vue'
import { lookUpMedia } from '../utils/media-lookup'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'

export type MediaNameState = 'found' | 'pending' | 'missing' | 'unavailable'

/** File names of the given media ids, read through the media list. `stateOf(id)` is `found` (the name is in `names`), `missing` once an answer to a request that asked for the id left it out, `pending` until the first answer that covers it, and `unavailable` when the role cannot list media or the lookup failed. Names and misses stay across a reload, and only the latest request's answer is kept. */
export function useMediaNames(ids: () => readonly string[]): {
  names: Ref<ReadonlyMap<string, string>>
  stateOf: (id: string) => MediaNameState
} {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const names = ref<ReadonlyMap<string, string>>(new Map())
  const missing = ref<ReadonlySet<string>>(new Set())
  const failed = ref(!capabilities.has('listMedia'))
  let latest = 0

  async function load(wanted: readonly string[]) {
    const request = ++latest
    failed.value = false
    if (!capabilities.has('listMedia')) {
      failed.value = true
      return
    }
    if (wanted.length === 0) return
    try {
      const found = await lookUpMedia(api, capabilities.route('listMedia'), wanted)
      if (request !== latest) return
      const foundNames = new Map(found.map((item) => [item.id, item.filename]))
      names.value = new Map([...names.value, ...foundNames])
      missing.value = new Set([
        ...[...missing.value].filter((id) => !foundNames.has(id)),
        ...wanted.filter((id) => !foundNames.has(id)),
      ])
      failed.value = false
    } catch {
      if (request === latest) failed.value = true
    }
  }

  watch(
    () => ids().join(','),
    () => {
      void load([...new Set(ids())])
    },
    { immediate: true },
  )

  function stateOf(id: string): MediaNameState {
    if (names.value.has(id)) return 'found'
    if (failed.value) return 'unavailable'
    return missing.value.has(id) ? 'missing' : 'pending'
  }
  return { names, stateOf }
}
