import { ref, shallowRef } from 'vue'
import type { Document } from '#kestrel-admin/types/api'
import { titleText } from '#kestrel-core/app/utils/title-text'
import { apiErrorCode, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { listedRecord } from '../utils/record-lists'
import { titleKeyOf } from '../utils/record-title'
import type { ValueNames } from '../utils/value-names'
import { useMediaNames } from './useMediaNames'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

type Read = Record<string, unknown> | 'missing' | 'unavailable'

/**
 * Looks up the names of the files and records a view asks for, files through the media list and records through
 * their collection. Asking for an id starts its reading; the answer changes reactively once it is there.
 */
export function useValueNames(): ValueNames {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { collections } = useCollections()
  const { primary } = useContentLocales()
  const { t } = useT()
  const files = ref<ReadonlySet<string>>(new Set())
  const { names: fileNames, stateOf } = useMediaNames(() => [...files.value].sort())
  const records = shallowRef<ReadonlyMap<string, Read>>(new Map())
  const asked = new Set<string>()

  async function read(key: string, id: string, collection: string): Promise<void> {
    let answer: Read = 'unavailable'
    if (capabilities.hasVerb(collection, 'readAny')) {
      try {
        answer = await api<Document>(capabilities.verbRoute(collection, 'readAny', { id }), {
          query: { locale: primary.value },
        })
      } catch (e) {
        if (apiErrorStatus(e) === 404 || apiErrorCode(e) === 'NOT_FOUND') answer = 'missing'
      }
    }
    records.value = new Map([...records.value, [key, answer]])
  }

  function once(key: string, start: () => void): void {
    if (asked.has(key)) return
    asked.add(key)
    queueMicrotask(start)
  }

  return (id, collection, labelField) => {
    if (collection === undefined) {
      once(id, () => {
        files.value = new Set([...files.value, id])
      })
      const name = fileNames.value.get(id)
      return name === undefined ? { state: stateOf(id) } : { name, state: 'found' }
    }
    const label =
      labelField ?? titleKeyOf(collections.value.find((entry) => entry.name === collection)?.fields ?? {}) ?? 'title'
    const listed = listedRecord(id)
    const record = listed !== undefined && label in listed ? listed : records.value.get(`${collection}/${id}`)
    if (record === undefined) {
      once(`${collection}/${id}`, () => {
        void read(`${collection}/${id}`, id, collection)
      })
      return { state: 'pending' }
    }
    if (record === 'missing' || record === 'unavailable') return { state: record }
    return { name: titleText(record[label]).trim() || t('common.untitled'), state: 'found' }
  }
}
