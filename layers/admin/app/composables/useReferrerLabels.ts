import { onScopeDispose, ref, watch, type Ref } from 'vue'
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

const PARALLEL_READS = 6

/**
 * The names the records of `refs` are shown under: the collection's name until the title has loaded, and for a single
 * document throughout. Each record is read once while the component is there, at most six at a time and none after the
 * component is gone; a read is a background request where `inBackground` holds when its record is added. `isLoading`
 * holds until the server has answered for a record. `canOpen` is `false` until then, for a record of a collection the
 * account is not served or may not read, and for one the server refused or does not have.
 */
export function useReferrerLabels(refs: Ref<RecordRef[]>, inBackground: () => boolean = () => false) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { collections } = useCollections()
  const { t, lang } = useT()
  const loaded = ref<Record<string, Loaded>>({})
  const asked = new Set<string>()
  const waiting: { record: RecordRef, background: boolean }[] = []
  let reading = 0

  const collectionOf = (r: RecordRef) => collections.value.find((c) => c.name === r.type)
  const collectionName = (r: RecordRef) => collectionLabel(collectionOf(r), r.type, lang.value)
  const isSingle = (r: RecordRef) => collectionOf(r)?.mode === 'single'
  const isRead = (r: RecordRef) => !isSingle(r) && capabilities.hasVerb(r.type, 'readAny')

  function settle(r: RecordRef, doc: Record<string, unknown> | null, canOpen: boolean): void {
    const single = isSingle(r)
    const label = referrerLabel(r, doc, findCollection(schema.value, r.type)?.fields, { single, label: collectionName(r), untitled: t('common.untitled') })
    loaded.value = { ...loaded.value, [referrerKey(r)]: { label, withCollection: !single && doc !== null, doc, canOpen } }
  }

  async function read(r: RecordRef, background: boolean): Promise<void> {
    try {
      const query = r.locale === undefined ? {} : { query: { locale: r.locale } }
      settle(r, await api<Record<string, unknown>>(capabilities.verbRoute(r.type, 'readAny', { id: r.id }), { ...query, background }), true)
    } catch (e) {
      const refused = refusedOrGone(e)
      if (!refused) console.error(`useReferrerLabels: could not load ${referrerKey(r)}`, e)
      settle(r, null, !refused)
    }
  }

  function readNext(): void {
    while (reading < PARALLEL_READS) {
      const next = waiting.shift()
      if (next === undefined) return
      reading += 1
      void read(next.record, next.background).finally(() => {
        reading -= 1
        readNext()
      })
    }
  }

  watch(refs, (list) => {
    for (const record of list) {
      if (asked.has(referrerKey(record))) continue
      asked.add(referrerKey(record))
      if (isRead(record)) waiting.push({ record, background: inBackground() })
      else settle(record, null, isSingle(record))
    }
    readNext()
  }, { immediate: true })

  onScopeDispose(() => waiting.splice(0))

  const labelOf = (r: RecordRef) => loaded.value[referrerKey(r)]?.label ?? collectionName(r)

  const displayOf = (r: RecordRef) => (loaded.value[referrerKey(r)]?.withCollection === true ? `${collectionName(r)} · ${labelOf(r)}` : labelOf(r))

  const docOf = (r: RecordRef) => loaded.value[referrerKey(r)]?.doc ?? null
  const isLoading = (r: RecordRef) => isRead(r) && loaded.value[referrerKey(r)] === undefined
  const canOpen = (r: RecordRef) => loaded.value[referrerKey(r)]?.canOpen === true
  return { labelOf, displayOf, docOf, isLoading, canOpen }
}
