import { computed, onUnmounted, shallowRef, watch } from 'vue'
import type { BulkJobFailure, CollectionTrashItem } from '#kestrel-admin/types/api'
import { failedItem } from '../utils/bulk-jobs'
import { entryFailure, type ResultPart, type ResultRow } from '../utils/bulk-result'
import { trashName } from '../utils/collection-trash'
import { findCollection } from '../utils/collections'
import { withMessage } from '../utils/display-text'
import { referrerPath } from '../utils/referrer-label'
import { restoreReason } from '../utils/restore-reason'
import { findInTrash } from '../utils/trash-lookup'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import type { JobRows, JobRowsOptions } from '#kestrel-admin/composables/useEntryRows'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** What a row of the trash is called in a result: its name, and its language where it is a translation alone. */
export const trashRowName = (item: CollectionTrashItem, name: string): string => (item.kind === 'translation' && item.locale !== null ? `${name} (${item.locale.toUpperCase()})` : name)

/**
 * The rows of a job that restores entries from the trash of a collection. An entry that is still in the trash leads
 * there, a restored one to its page; what stayed of its translations is listed below it.
 */
export function useRestoreRows({ job, origin, result }: JobRowsOptions): JobRows {
  const deps = useActionDeps()
  const { t } = deps
  const { schema } = useSchema()
  const { blocks } = useBlocks()
  const inTrash = shallowRef<ReadonlyMap<string, CollectionTrashItem | null>>(new Map())
  let there = true

  const collection = computed(() => findCollection(schema.value, job().collection))
  const fields = computed(() => collection.value?.fields ?? {})
  const failures = computed(() => result.value?.failures ?? [])
  const isGone = (failure: BulkJobFailure) => failure.code === 'NOT_FOUND'
  const documentOf = ({ id, translations }: BulkJobFailure): string | undefined =>
    origin()?.documents?.[id] ?? translations?.map((part) => inTrash.value.get(part.id)?.documentId).find((document) => document !== undefined)

  const wanted = computed(() => [
    ...failures.value.flatMap((failure) => {
      if (failure.written === true) return documentOf(failure) === undefined ? (failure.translations ?? []).map((part) => part.id) : []
      return isGone(failure) || origin()?.names[failure.id] !== undefined ? [] : [failure.id]
    }),
    ...(result.value?.left ?? []).filter((id) => origin()?.names[id] === undefined),
  ].filter((id) => !inTrash.value.has(id)))
  const stop = watch(() => wanted.value.join(), async (asked) => {
    if (asked === '') return
    const ids = asked.split(',')
    const found = await findInTrash(deps, job().collection, new Set(ids)).catch(() => undefined)
    if (there && found !== undefined) inTrash.value = new Map([...inTrash.value, ...ids.map((id) => [id, found.get(id) ?? null] as const)])
  }, { immediate: true })
  onUnmounted(() => {
    there = false
    stop()
  })

  const documentRef = (id: string) => ({ type: job().collection, id, fields: [] })
  const isUnnamed = (failure: BulkJobFailure) => failure.written === true && origin()?.names[failure.id] === undefined
  const unnamed = computed(() => failures.value.filter(isUnnamed).flatMap((failure) => documentOf(failure) ?? (wanted.value.length > 0 ? [] : [failure.id])).map(documentRef))
  const { labelOf, canOpen } = useReferrerLabels(unnamed, () => true)

  function shown(id: string, gone = false): Pick<ResultRow, 'id' | 'name' | 'to'> {
    const item = inTrash.value.get(id)
    const own = origin()?.names[id] ?? (item ? trashRowName(item, trashName(item, t('common.untitled'), fields.value)) : undefined)
    const link = gone || item === null ? {} : { to: `/admin/${job().collection}?trash=1` }
    return { id, name: own ?? t('bulkJob.deletedEntry'), ...link }
  }

  function restored(failure: BulkJobFailure): Pick<ResultRow, 'id' | 'name' | 'to'> {
    const ref = documentRef(documentOf(failure) ?? failure.id)
    const opens = documentOf(failure) !== undefined || canOpen(ref)
    return { id: failure.id, name: origin()?.names[failure.id] ?? labelOf(ref), ...(opens ? { to: referrerPath(ref) } : {}) }
  }

  function worded(failure: Omit<BulkJobFailure, 'translations'>, kind: CollectionTrashItem['kind']) {
    const item = inTrash.value.get(failure.id)
    const { reason, holderId } = restoreReason(deps, failedItem(failure), {
      item: item ?? { kind, fields: {} }, fields: fields.value, definitions: blocks.value, hasState: collection.value?.workflow !== undefined,
    })
    return { reason, ...(holderId === undefined ? {} : { refs: [documentRef(holderId)], refsLabel: t('trash.refusal.holderLabel') }) }
  }

  const partsOf = (failure: BulkJobFailure): ResultPart[] => (failure.translations ?? []).map((part) => {
    const { reason, ...holder } = worded(part, 'translation')
    return { id: part.id, reason: withMessage(reason, (message) => (part.locale === null ? message : `${part.locale.toUpperCase()}: ${message}`)), ...holder }
  })

  return {
    rows: computed(() => failures.value.map((failure) => {
      const { reason, ...holder } = worded(failure, 'document')
      const parts = partsOf(failure)
      return {
        ...entryFailure(failedItem(failure), parts.length > 0 ? { message: t('trash.keptReasons') } : reason), triable: failure.retryable, ...holder,
        ...(parts.length > 0 ? { parts } : {}),
        ...(failure.written === true ? restored(failure) : shown(failure.id, isGone(failure))),
      }
    })),
    left: computed(() => (result.value?.left ?? []).map((id) => shown(id))),
  }
}
