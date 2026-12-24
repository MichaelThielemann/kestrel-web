import { ref, watch, type Ref } from 'vue'
import { findCollection } from '../utils/collections'
import { collectionLabel, referrerKey, referrerLabel, type RecordRef } from '../utils/referrer-label'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

interface Loaded { label: string, withCollection: boolean, doc: Record<string, unknown> | null, canOpen: boolean }

const refusedOrGone = (e: unknown): boolean => e instanceof ApiError && (e.status === 403 || e.status === 404)

/**
 * The names the records of `refs` are shown under: the collection's name until the title has loaded, and for a single
 * document throughout. `canOpen` is `false` for a record of a collection the account is not served or may not read,
 * and for one the server refused or does not have.
 */
export function useReferrerLabels(refs: Ref<RecordRef[]>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { collections } = useCollections()
  const { t, lang } = useT()
  const loaded = ref<Record<string, Loaded>>({})

  const collectionOf = (r: RecordRef) => collections.value.find((c) => c.name === r.type)
  const collectionName = (r: RecordRef) => collectionLabel(collectionOf(r), r.type, lang.value)

  watch(refs, async (list) => {
    const missing = list.filter((r) => !(referrerKey(r) in loaded.value))
    await Promise.all(missing.map(async (r) => {
      const single = collectionOf(r)?.mode === 'single'
      const readable = capabilities.hasVerb(r.type, 'readAny')
      let canOpen = single || readable
      const doc = !single && readable
        ? await api<Record<string, unknown>>(capabilities.verbRoute(r.type, 'readAny', { id: r.id }), r.locale === undefined ? {} : { query: { locale: r.locale } }).catch((e: unknown) => {
            if (refusedOrGone(e)) canOpen = false
            else console.error(`useReferrerLabels: could not load ${referrerKey(r)}`, e)
            return null
          })
        : null
      const label = referrerLabel(r, doc, findCollection(schema.value, r.type)?.fields, { single, label: collectionName(r), untitled: t('common.untitled') })
      loaded.value = { ...loaded.value, [referrerKey(r)]: { label, withCollection: !single && doc !== null, doc, canOpen } }
    }))
  }, { immediate: true })

  const labelOf = (r: RecordRef) => loaded.value[referrerKey(r)]?.label ?? collectionName(r)

  const displayOf = (r: RecordRef) => (loaded.value[referrerKey(r)]?.withCollection === true ? `${collectionName(r)} · ${labelOf(r)}` : labelOf(r))

  const docOf = (r: RecordRef) => loaded.value[referrerKey(r)]?.doc ?? null
  const canOpen = (r: RecordRef) => loaded.value[referrerKey(r)]?.canOpen ?? collectionOf(r) !== undefined
  return { labelOf, displayOf, docOf, canOpen }
}
