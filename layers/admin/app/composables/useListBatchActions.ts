import { computed, ref, type ComputedRef } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { bulkDelete, bulkSetStatus, previewBulkDelete } from '../actions/list'
import { itemReasonDisplay, toastUnexpected, type ItemNames } from '../actions/steps/notify'
import type { EachItemResult, EachReport } from '../actions/types'
import { isAnsweredRefusal } from '../utils/api-failure'
import { isVersionUnknown } from '../utils/save-conflict'
import { bulkTransition } from '../utils/workflow-transitions'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

/** A record the server refused to delete, with the records that refer to it. */
export interface DeleteConflict { id: string; refs: ReferenceTo[] }

/** An entry the publish dialog could not publish: why, and whether that is an expected refusal such as a missing permission. */
export interface PublishFailure { id: string; reason: DisplayText; refused: boolean }

const isRefused = (item: EachItemResult<unknown>): boolean => isAnsweredRefusal(item) || isVersionUnknown(item)

export function useListBatchActions(
  collection: ComputedRef<string>,
  refetch: () => void | Promise<void>,
  workflow: ComputedRef<Workflow | undefined>,
  names?: ItemNames,
  updatedAtOf: (id: string) => number | null = () => null,
  open?: (id: string) => void,
) {
  const deps = useActionDeps()
  const { schema } = useSchema()

  const def = computed(() => schema.value?.collections.find((c) => c.name === collection.value))
  const steps = computed(() => (def.value?.transitions === undefined ? undefined : { publish: bulkTransition(def.value, true), unpublish: bulkTransition(def.value, false) }))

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

  const publishOpen = ref(false)
  const publishIds = ref<string[]>([])
  const publishLocale = ref<string | undefined>(undefined)
  const publishFailures = ref<PublishFailure[]>([])
  const publishDone = ref(0)
  const publishVersions = ref<Record<string, number | null>>({})
  const publishUpdatedAt = (id: string): number | null => publishVersions.value[id] ?? null

  function transitionFor(live: boolean) {
    const transition = live ? steps.value?.publish : steps.value?.unpublish
    return transition === undefined ? {} : { transition }
  }

  async function runSetStatus(ids: string[], live: boolean, locale: string | undefined, confirmed: boolean): Promise<EachReport<unknown> | null> {
    const current = workflow.value
    if (!current) return null
    const versionOf = live ? publishUpdatedAt : updatedAtOf
    const r = await runAction(bulkSetStatus, { deps, collection: collection.value, ids, workflow: current, live, confirmed, ...transitionFor(live), inline: live, locale, names, updatedAtOf: versionOf, ...(open ? { open } : {}), ops, refresh: refetch })
    toastUnexpected(deps, r)
    return r.ok ? (r.result ?? null) : null
  }

  async function setStatus(ids: string[], live: boolean, locale?: string) {
    if (!workflow.value || !ids.length) return
    if (!live) {
      await runSetStatus(ids, false, locale, false)
      return
    }
    publishIds.value = ids
    publishVersions.value = Object.fromEntries(ids.map((id) => [id, updatedAtOf(id)]))
    publishLocale.value = locale
    publishFailures.value = []
    publishDone.value = 0
    publishOpen.value = true
  }

  async function confirmPublish() {
    const refused = publishFailures.value.filter((failure) => failure.refused)
    const ids = publishFailures.value.length ? publishFailures.value.filter((failure) => !failure.refused).map((failure) => failure.id) : publishIds.value
    if (!ids.length) return
    const report = await runSetStatus(ids, true, publishLocale.value, true)
    if (report === null) return
    publishDone.value += report.succeeded
    const failed = report.results
      .filter((item) => !item.ok)
      .map((item) => ({ id: item.id, reason: itemReasonDisplay(deps.t, item), refused: isRefused(item) }))
    if (!failed.length && !refused.length) {
      publishOpen.value = false
      return
    }
    publishFailures.value = publishIds.value.flatMap((id) => [...refused, ...failed].filter((failure) => failure.id === id))
  }

  return {
    busy, error, errorTone, deleteOpen, deleteReport, deleteName, deleteConflicts, deleteOutcome, askDelete, confirmDelete,
    steps, setStatus, publishOpen, publishIds, publishLocale, publishFailures, publishDone, publishUpdatedAt, confirmPublish,
  }
}
