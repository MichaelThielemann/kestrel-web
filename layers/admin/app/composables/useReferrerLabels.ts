import { ref, watch, type Ref } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import { findCollection } from '../utils/collections'
import { collectionLabel, referrerKey, referrerLabel } from '../utils/referrer-label'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

interface Loaded { label: string, withCollection: boolean, doc: Record<string, unknown> | null }

/** The names the records of `refs` are shown under: the collection's name until the title has loaded, and for a single document throughout. */
export function useReferrerLabels(refs: Ref<ReferenceTo[]>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { collections } = useCollections()
  const { t, lang } = useT()
  const loaded = ref<Record<string, Loaded>>({})

  const collectionOf = (r: ReferenceTo) => collections.value.find((c) => c.name === r.type)
  const collectionName = (r: ReferenceTo) => collectionLabel(collectionOf(r), r.type, lang.value)

  watch(refs, async (list) => {
    const missing = list.filter((r) => !(referrerKey(r) in loaded.value))
    await Promise.all(missing.map(async (r) => {
      const single = collectionOf(r)?.mode === 'single'
      const doc = !single && capabilities.hasVerb(r.type, 'readAny')
        ? await api<Record<string, unknown>>(capabilities.verbRoute(r.type, 'readAny', { id: r.id })).catch((e: unknown) => {
            console.error(`useReferrerLabels: could not load ${referrerKey(r)}`, e)
            return null
          })
        : null
      const label = referrerLabel(r, doc, findCollection(schema.value, r.type)?.fields, { single, label: collectionName(r), untitled: t('common.untitled') })
      loaded.value = { ...loaded.value, [referrerKey(r)]: { label, withCollection: !single && doc !== null, doc } }
    }))
  }, { immediate: true })

  const labelOf = (r: ReferenceTo) => loaded.value[referrerKey(r)]?.label ?? collectionName(r)

  const displayOf = (r: ReferenceTo) => (loaded.value[referrerKey(r)]?.withCollection === true ? `${collectionName(r)} · ${labelOf(r)}` : labelOf(r))

  const docOf = (r: ReferenceTo) => loaded.value[referrerKey(r)]?.doc ?? null
  return { labelOf, displayOf, docOf }
}
