import { computed, onMounted, ref, type Ref } from 'vue'
import type { CollectionTrashPage } from '#kestrel-admin/types/api'
import { DEFAULT_PER_PAGE, clampPerPage } from '#kestrel-admin/utils/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import { emptyCollectionTrash, purgeTrash, restoreTrash, TRASH_BLOCK_SIZE, type TrashPurgeReport, type TrashRestoreReport } from '../actions/collectionTrash'
import { inBlocks } from '../actions/mediaPrecheck'
import { toastUnexpected } from '../actions/steps/notify'
import { apiErrorText } from '../utils/api-failure'
import { liveTrashRows, restoredCount, trashProblems, trashLocales, trashName, type TrashProblem } from '../utils/collection-trash'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** The number of rows in a collection's trash, for the list's entry to it; `null` while unknown or without access. */
export function useCollectionTrashCount(collection: Ref<string>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const count = ref<number | null>(null)

  async function refresh() {
    if (!capabilities.hasVerb(collection.value, 'trash')) return
    try {
      count.value = (await api<CollectionTrashPage>(capabilities.verbRoute(collection.value, 'trash'), { query: { limit: 1 } })).total
    } catch {
      count.value = null
    }
  }

  onMounted(refresh)
  return { count, refresh }
}

/** What the trash dialog asks for or reports: a final delete of chosen rows, emptying the trash, the rows that come back live and need a confirmation, or the rows a restore could not bring back. */
export interface TrashDialogState {
  mode: 'purge' | 'empty' | 'restore' | 'problems'
  rows: { id: string, name: string, locales: string[] }[]
  total: number
  /** For `problems`: how many rows the restore ran over, and how many of them came back at all. */
  attempted: number
  restored: number
  progress: { done: number, total: number } | null
  stoppable: boolean
  failure: string | null
  problems: TrashProblem[]
  finished: boolean
}

function dialogState(mode: TrashDialogState['mode'], init: Partial<TrashDialogState> = {}): TrashDialogState {
  return { mode, rows: [], total: 0, attempted: 0, restored: 0, progress: null, stoppable: false, failure: null, problems: [], finished: false, ...init }
}

/** The trash of one collection: a page of rows, a selection, restoring at once and deleting for good after a dialog. A restore that a row's path, unique value or references refuse is reported in a dialog; the rest still come back. `onSettled` runs once an action is over and its dialog closed, so the view can put focus back. */
export function useCollectionTrash(collection: Ref<string>, opts: { workflow?: Ref<Workflow | undefined>, onSettled?: () => void } = {}) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const deps = useActionDeps()
  const toasts = useToast()
  const { t } = useT()

  const items = ref<CollectionTrashPage['items']>([])
  const total = ref(0)
  const recordsActor = ref(false)
  const page = ref(1)
  const maxLimit = computed(() => capabilities.verbMaxLimit(collection.value, 'trash'))
  const chosenPerPage = ref(DEFAULT_PER_PAGE)
  const perPage = computed(() => clampPerPage(chosenPerPage.value, maxLimit.value))
  const loading = ref(true)
  const busy = ref(false)
  const error = ref<string | null>(null)
  const dialog = ref<TrashDialogState | null>(null)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)))
  const selection = useListSelection(computed(() => items.value))
  let pending: string[] = []
  let controller: AbortController | null = null
  let token = 0

  const canRestore = computed(() => capabilities.hasVerb(collection.value, 'restoreFromTrash'))
  const canPurge = computed(() => capabilities.hasVerb(collection.value, 'purgeTrash'))
  const canEmpty = computed(() => capabilities.hasVerb(collection.value, 'emptyTrash'))
  const untitled = () => t('common.untitled')
  let names = new Map<string, string>()
  const nameOf = (id: string) => names.get(id) ?? id

  function remember(): void {
    names = new Map(items.value.map((item) => [item.id, trashName(item, untitled())]))
  }

  async function load() {
    const my = ++token
    loading.value = true
    error.value = null
    try {
      const res = await api<CollectionTrashPage>(capabilities.verbRoute(collection.value, 'trash'), { query: { limit: perPage.value, offset: (page.value - 1) * perPage.value } })
      if (my !== token) return
      items.value = res.items
      total.value = res.total
      recordsActor.value = res.recordsActor
      const listed = new Set(res.items.map((item) => item.id))
      for (const id of [...selection.selected]) if (!listed.has(id)) selection.selected.delete(id)
      if (!res.items.length && page.value > 1) {
        page.value = Math.min(page.value - 1, totalPages.value)
        await load()
      }
    } catch (e) {
      if (my === token) error.value = apiErrorText(t, e, t('trash.loadError'))
    } finally {
      if (my === token) loading.value = false
    }
  }

  function setPage(p: number) { page.value = p; void load() }
  function setPerPage(n: number) { chosenPerPage.value = n; page.value = 1; void load() }

  function restore(ids: string[]) {
    const chosen = items.value.filter((item) => ids.includes(item.id))
    if (!chosen.length || busy.value || !canRestore.value) return Promise.resolve()
    const live = liveTrashRows(chosen, ids, opts.workflow?.value)
    if (!live.length) return runRestore(ids, false)
    remember()
    pending = ids
    dialog.value = dialogState('restore', { rows: live.map((item) => ({ id: item.id, name: trashName(item, untitled()), locales: trashLocales(item) })), total: chosen.length })
    return Promise.resolve()
  }

  async function runRestore(ids: string[], confirmed: boolean) {
    const chosen = items.value.filter((item) => ids.includes(item.id))
    busy.value = true
    remember()
    const reported: { report?: TrashRestoreReport } = {}
    const r = await runAction(restoreTrash, { deps, collection: collection.value, items: chosen, confirmed, refresh: load, report: (report) => { reported.report = report } }).finally(() => { busy.value = false })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (!report) return
    for (const outcome of report.outcomes) if (outcome.restored) selection.selected.delete(outcome.id)
    const back = restoredCount(report.outcomes)
    const problems = trashProblems(t, report.outcomes, nameOf, (id) => `/admin/${collection.value}/${id}`)
    if (problems.length) {
      dialog.value = dialogState('problems', { problems, attempted: report.outcomes.length, restored: back, finished: true })
      return
    }
    if (back > 0) toasts.success(back === 1 ? t('trash.restored') : t('trash.restoredPlural', { n: back }))
    opts.onSettled?.()
  }

  function askPurge(ids: string[]) {
    if (!ids.length || !canPurge.value) return
    remember()
    pending = ids
    const rows = ids.flatMap((id) => {
      const item = items.value.find((entry) => entry.id === id)
      return item ? [{ id, name: trashName(item, untitled()), locales: trashLocales(item) }] : []
    })
    dialog.value = dialogState('purge', { rows, total: rows.length })
  }

  function askEmpty() {
    if (!canEmpty.value || !total.value) return
    dialog.value = dialogState('empty', { total: total.value })
  }

  function onProgress(done: number, all: number) {
    if (dialog.value && all > 1) dialog.value = { ...dialog.value, progress: { done, total: all }, stoppable: done < all - 1 }
  }

  async function confirm() {
    const current = dialog.value
    if (!current || current.finished || current.mode === 'problems' || busy.value) return
    if (current.mode === 'restore') {
      dialog.value = null
      await runRestore(pending, true)
      return
    }
    busy.value = true
    const purging = current.mode === 'purge'
    controller = purging ? new AbortController() : null
    dialog.value = { ...current, stoppable: purging && inBlocks(pending, TRASH_BLOCK_SIZE).length > 1 }
    const reported: { report?: TrashPurgeReport } = {}
    const report = (rep: TrashPurgeReport) => { reported.report = rep }
    const r = purging
      ? await runAction(purgeTrash, { deps, collection: collection.value, ids: pending, refresh: load, signal: controller?.signal, onProgress, report })
      : await runAction(emptyCollectionTrash, { deps, collection: collection.value, refresh: load, report })
    controller = null
    toastUnexpected(deps, r)
    busy.value = false
    const outcome = (r.ok ? r.result : undefined) ?? reported.report
    if (outcome) settle(outcome)
  }

  function settle(report: TrashPurgeReport) {
    if (report.purged > 0) toasts.success(report.purged === 1 ? t('trash.purged') : t('trash.purgedPlural', { n: report.purged }))
    if (report.failure !== null || report.cancelled) {
      if (dialog.value) dialog.value = { ...dialog.value, failure: report.failure ?? t('trash.purgeStopped'), progress: null, stoppable: false, finished: true }
      return
    }
    dialog.value = null
    opts.onSettled?.()
  }

  function cancel() {
    if (busy.value) {
      if (dialog.value?.stoppable) controller?.abort()
      return
    }
    const settled = dialog.value?.finished === true
    dialog.value = null
    if (settled) opts.onSettled?.()
  }

  onMounted(load)

  return {
    items, total, recordsActor, page, perPage, maxLimit, totalPages, loading, busy, error, dialog, selection,
    canRestore, canPurge, canEmpty, load, setPage, setPerPage, restore, askPurge, askEmpty, confirm, cancel,
  }
}
