import { computed, ref, type ComputedRef } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { bulkDelete, bulkSetStatus, previewBulkDelete } from '../actions/list'
import { toastUnexpected, type ItemNames } from '../actions/steps/notify'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

/** A record the server refused to delete, with the records that refer to it. */
export interface DeleteConflict { id: string; refs: ReferenceTo[] }

export function useListBatchActions(
  collection: ComputedRef<string>,
  refetch: () => void | Promise<void>,
  workflow: ComputedRef<Workflow | undefined>,
  names?: ItemNames,
) {
  const deps = useActionDeps()
  const { schema } = useSchema()

  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const errorTone = ref<'warning' | null>(null)
  const ops = {
    setBusy: (on: boolean) => { busy.value = on },
    busy: () => busy.value,
    setError: (message: DisplayText | null, tone?: 'warning') => { error.value = message; errorTone.value = message === null ? null : (tone ?? null) },
  }

  const deleteOpen = ref(false)
  const deleteReport = ref<BatchDeleteReport | null>(null)
  const deleteIds = ref<string[]>([])
  const deleteConflicts = ref<DeleteConflict[]>([])
  const deleteOutcome = ref<{ done: number; total: number } | null>(null)

  const deleteName = computed(() => (deleteIds.value.length === 1 && deleteIds.value[0] !== undefined ? names?.(deleteIds.value[0]) : undefined))

  async function askDelete(ids: string[]) {
    if (!ids.length) return
    deleteIds.value = ids
    deleteConflicts.value = []
    deleteOutcome.value = null
    const capability = schema.value?.collections.find((c) => c.name === collection.value)?.capabilities.referrers
    const r = await runAction(previewBulkDelete, { deps, collection: collection.value, ids, capability })
    toastUnexpected(deps, r)
    deleteReport.value = r.ok ? (r.result ?? null) : null
    deleteOpen.value = true
  }

  async function confirmDelete() {
    deleteConflicts.value = []
    const r = await runAction(bulkDelete, {
      deps, collection: collection.value, ids: deleteIds.value, confirmed: true, names, ops, refresh: refetch,
      onConflict: (id, refs) => { deleteConflicts.value = [...deleteConflicts.value, { id, refs }] },
    })
    toastUnexpected(deps, r)
    deleteOutcome.value = { done: r.ok ? (r.result?.succeeded ?? 0) : 0, total: deleteIds.value.length }
    if (r.ok && !deleteConflicts.value.length) deleteOpen.value = false
  }

  async function setStatus(ids: string[], live: boolean, locale?: string) {
    const current = workflow.value
    if (!current) return
    const r = await runAction(bulkSetStatus, { deps, collection: collection.value, ids, workflow: current, live, locale, names, ops, refresh: refetch })
    toastUnexpected(deps, r)
  }

  return { busy, error, errorTone, deleteOpen, deleteReport, deleteName, deleteConflicts, deleteOutcome, askDelete, confirmDelete, setStatus }
}
