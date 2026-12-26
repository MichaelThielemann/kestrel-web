import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import { askingAs } from '../utils/asking-as'
import { usePauseRetry } from './usePauseRetry'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { bulkDelete, previewBulkDelete } from '../actions/list'
import { toastUnexpected } from '../actions/steps/notify'
import type { BusyPort, RefreshPort } from '../actions/types'
import type { ListedEntries } from './useListBatchActions'
import { entryFailure, type EntryFailure } from '../utils/bulk-result'
import { doneText, type BulkVerb } from '../utils/bulk-outcome'
import { publicBefore } from '../utils/bulk-undo'
import type { BatchDeleteReport } from '../utils/collection-ops'
import type { SelectionFacts } from '../utils/selection-facts'
import { copyProbe } from '../utils/copy-probe'
import { liveProbe } from '../utils/live-probe'
import { readVersions, type RecordVersions } from '../utils/record-versions'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { originOf, type useBulkStart } from '#kestrel-admin/composables/useBulkStart'
import { useEntryReason } from '#kestrel-admin/composables/useEntryReason'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** A record the server refused to delete, with the records that refer to it. */
export interface DeleteConflict { id: string; refs: ReferenceTo[] }

interface ListDeleteOptions {
  collection: ComputedRef<AdminCollection | undefined>
  name: ComputedRef<string>
  ops: BusyPort
  refresh: RefreshPort
  listed: Required<Pick<ListedEntries, 'updatedAtOf' | 'stateOf' | 'shownFacts'>> & ListedEntries
  bulk: ReturnType<typeof useBulkStart>
  mostInTab: () => number
  onStarted: () => void
}

/** Deleting entries of a list: the check beforehand, the dialog that asks, and how each entry went where several were deleted. */
export function useListDelete(opts: ListDeleteOptions) {
  const deps = useActionDeps()
  const { schema } = useSchema()
  const reasonOf = useEntryReason(() => opts.collection.value)

  const deleteOpen = ref(false)
  const deleteReport = ref<BatchDeleteReport | null>(null)
  const deleteFacts = shallowRef<SelectionFacts | null>(null)
  const deleteIds = ref<string[]>([])
  const deleteConflicts = ref<DeleteConflict[]>([])
  const deleteFailures = shallowRef<EntryFailure[]>([])
  const deleteDone = ref(0)
  const checking = ref(false)
  const names = shallowRef<ReadonlyMap<string, string | undefined>>(new Map())
  const versions = shallowRef<RecordVersions>(new Map())
  let listedIn: string | undefined

  const nameOf = (id: string): string | undefined => names.value.get(id)
  const deleteName = computed(() => (deleteIds.value.length === 1 && deleteIds.value[0] !== undefined ? nameOf(deleteIds.value[0]) : undefined))
  const deleteVerb = computed((): BulkVerb => ({ kind: opts.collection.value?.capabilities.trash === undefined ? 'delete' : 'trash' }))

  watch(deleteOpen, (open) => {
    if (open || deleteDone.value === 0) return
    deps.toast.success(doneText(deps.t, deleteVerb.value, deleteDone.value))
    deleteDone.value = 0
  })

  async function askDelete(ids: string[], locale?: string) {
    if (!ids.length || opts.ops.busy()) return
    deleteIds.value = ids
    listedIn = locale
    names.value = new Map(ids.map((id) => [id, opts.listed.nameOf?.(id)]))
    deleteConflicts.value = []
    deleteFailures.value = []
    deleteDone.value = 0
    opts.bulk.failure.value = null
    const def = opts.collection.value
    const live = liveProbe(schema.value, opts.name.value)
    opts.ops.setBusy(true)
    checking.value = true
    try {
      const read = await readVersions(deps, opts.name.value, ids, opts.listed.updatedAtOf)
      versions.value = read
      deleteIds.value = opts.bulk.admit(def?.bulk?.delete, ids, (id) => read.get(id), opts.mostInTab())
      const r = deleteIds.value.length === 0 ? undefined : await runAction(previewBulkDelete, {
        deps, collection: opts.name.value, ids: deleteIds.value, capability: def?.capabilities.referrers, many: def?.capabilities.referrersMany,
        live, locales: schema.value?.locales.all, shown: locale,
        shownState: opts.listed.stateOf, entries: opts.listed.total?.(),
        copies: copyProbe(schema.value, opts.name.value, (id) => opts.listed.copyOf?.(id)),
      })
      if (r !== undefined) toastUnexpected(deps, r)
      const report = r?.ok === true ? (r.result ?? null) : null
      show(report, ids.length)
      deleteOpen.value = true
    } finally {
      opts.ops.setBusy(false)
      checking.value = false
    }
  }

  function show(report: BatchDeleteReport | null, chosen: number) {
    deleteReport.value = report
    const going = remaining()
    deleteFacts.value = report === null ? null : { ...opts.listed.shownFacts(going), chosen, copies: report.copies, copiesUnknown: report.copiesUnknown, inTab: opts.bulk.staysInTab(opts.collection.value?.bulk?.delete, going.length) }
  }

  async function recheckDelete(background?: boolean) {
    const ids = deleteIds.value
    if (!deleteOpen.value || !deleteReport.value?.pause || opts.ops.busy()) return
    const def = opts.collection.value
    const r = await runAction(previewBulkDelete, {
      deps: { ...deps, api: askingAs(deps.api, background) }, collection: opts.name.value, ids, capability: def?.capabilities.referrers, many: def?.capabilities.referrersMany,
      live: liveProbe(schema.value, opts.name.value), locales: schema.value?.locales.all, shown: listedIn,
      shownState: opts.listed.stateOf, entries: opts.listed.total?.(),
      copies: copyProbe(schema.value, opts.name.value, (id) => opts.listed.copyOf?.(id)),
    })
    toastUnexpected(deps, r)
    if (r.ok && r.result && deleteOpen.value && ids === deleteIds.value) show(r.result, deleteFacts.value?.chosen ?? ids.length)
  }

  usePauseRetry(() => (deleteOpen.value ? deleteReport.value?.pause ?? null : null), recheckDelete)

  function remaining(): string[] {
    if (deleteFailures.value.length > 0) return deleteFailures.value.filter((failure) => failure.triable).map((failure) => failure.id)
    const staying = new Set(deleteReport.value?.blocked.map((entry) => entry.id))
    return deleteReport.value?.order.filter((id) => !staying.has(id)) ?? deleteIds.value
  }

  async function startJob(ids: readonly string[]): Promise<boolean> {
    const live = publicBefore(opts.collection.value, deleteReport.value, ids.length)
    const job = { route: opts.collection.value?.bulk?.delete, entries: ids.map((id) => ({ id, updatedAt: versions.value.get(id) })), origin: { ...originOf(ids, nameOf, listedIn), ...(live === undefined ? {} : { live }) } }
    if (deleteFailures.value.length > 0 || !opts.bulk.asJob(job)) return false
    if (await opts.bulk.start(job)) {
      deleteOpen.value = false
      opts.onStarted()
    }
    return true
  }

  async function confirmDelete() {
    deleteConflicts.value = []
    const ids = remaining()
    if (ids.length === 0 || await startJob(ids)) return
    const several = deleteIds.value.length > 1
    const r = await runAction(bulkDelete, {
      deps, collection: opts.name.value, ids, confirmed: true, names: nameOf, updatedAtOf: (id) => versions.value.get(id), versionHidden: () => opts.collection.value?.partial === true && ids.every((id) => opts.listed.updatedAtOf(id) === null), inline: several, ops: opts.ops, refresh: opts.refresh,
      onConflict: (id, refs) => { if (!several) deleteConflicts.value = [...deleteConflicts.value, { id, refs }] },
    })
    toastUnexpected(deps, r)
    if (!several) {
      if (r.ok && !deleteConflicts.value.length) deleteOpen.value = false
      return
    }
    if (!r.ok || r.result === undefined) return
    deleteDone.value += r.result.succeeded
    const kept = deleteFailures.value.filter((failure) => !failure.triable)
    deleteFailures.value = [...kept, ...r.result.results.filter((item) => !item.ok).map((item) => entryFailure(item, reasonOf(item)))]
    if (deleteFailures.value.length === 0) deleteOpen.value = false
  }

  return { deleteOpen, deleteReport, deleteFacts, deleteName, deleteNameOf: nameOf, checking, deleteConflicts, deleteFailures, deleteDone, deleteVerb, askDelete, recheckDelete, confirmDelete }
}
