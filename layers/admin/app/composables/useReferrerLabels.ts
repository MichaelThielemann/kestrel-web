import { ref, watch, type Ref } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { findCollection } from '../utils/collections'
import { collectionLabel, referrerKey, referrerLabel } from '../utils/referrer-label'

/** The names the records of `refs` are shown under: the collection's name until the title has loaded, and for a single document throughout. */
export function useReferrerLabels(refs: Ref<ReferenceTo[]>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { collections } = useCollections()
  const { t, lang } = useT()
  const labels = ref<Record<string, string>>({})

  const collectionOf = (r: ReferenceTo) => collections.value.find((c) => c.name === r.type)
  const nameOf = (r: ReferenceTo) => ({ single: collectionOf(r)?.mode === 'single', label: collectionLabel(collectionOf(r), r.type, lang.value), untitled: t('list.untitled') })

  watch(refs, async (list) => {
    const missing = list.filter((r) => !(referrerKey(r) in labels.value))
    await Promise.all(missing.map(async (r) => {
      const single = collectionOf(r)?.mode === 'single'
      const doc = !single && capabilities.hasVerb(r.type, 'readAny')
        ? await api<Record<string, unknown>>(capabilities.verbRoute(r.type, 'readAny', { id: r.id })).catch((e: unknown) => {
            console.error(`useReferrerLabels: could not load ${referrerKey(r)}`, e)
            return null
          })
        : null
      labels.value = { ...labels.value, [referrerKey(r)]: referrerLabel(r, doc, findCollection(schema.value, r.type)?.fields, nameOf(r)) }
    }))
  }, { immediate: true })

  const labelOf = (r: ReferenceTo) => labels.value[referrerKey(r)] ?? nameOf(r).label
  return { labelOf }
}
