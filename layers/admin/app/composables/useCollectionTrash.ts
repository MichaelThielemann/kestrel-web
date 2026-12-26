import { joinTexts, type DisplayText, type FailureParts } from '../utils/display-text'
import { preparePatterns } from './usePatternEngine'
import { computed, nextTick, onMounted, ref, type Ref } from 'vue'
import type { CollectionTrashPage } from '#kestrel-admin/types/api'
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { DEFAULT_PER_PAGE, clampPerPage } from '#kestrel-admin/utils/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import { emptyCollectionTrash, purgeTrash, restoreTrash, TRASH_BLOCK_SIZE, type TrashPurgeReport, type TrashRestoreOutcome } from '../actions/collectionTrash'
import { inBlocks } from '../utils/in-blocks'
import { toastUnexpected } from '../actions/steps/notify'
import { apiErrorDisplay } from '../utils/api-failure'
import { gapPlaces } from '../utils/gap-places'
import { liveCount, restoredCount, type TrashComesBack, trashProblems, trashLocales, trashName, type TrashProblem } from '../utils/collection-trash'
import { seesServerDetail } from '../utils/reason-text'
import type { RestoredNotice } from '../utils/restore-notes'
import { trashReturn, type TrashReturn } from '../utils/trash-draft'
import { omissionFix, omissionLines } from '../utils/trash-omissions'
import { afterRestore, agreedTo, nextQuestions, type TrashQuestion, type TrashRequest } from '../utils/trash-questions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useJobReload } from '#kestrel-admin/composables/useJobReload'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { useTrashNotices } from '#kestrel-admin/composables/useTrashNotices'
import { useTrashRestoreJob } from '#kestrel-admin/composables/useTrashRestoreJob'

/** The number of rows in a collection's trash, for the list's entry to it; `null` while unknown or without access. */
export function useCollectionTrashCount(collection: Ref<string>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const count = ref<number | null>(null)

  async function refresh(background = false) {
    if (!capabilities.hasVerb(collection.value, 'trash')) return
    try {
      count.value = (await api<CollectionTrashPage>(capabilities.verbRoute(collection.value, 'trash'), { query: { limit: 1 }, background })).total
    } catch {
      count.value = null
    }
  }

  onMounted(() => { void refresh() })
  return { count, refresh }
}

/** What the trash dialog asks for or reports: a final delete of chosen rows, emptying the trash, the rows a restore left to confirm, the rows a restore could not bring back, or how far a delete for good got before it stopped or failed. */
export interface TrashDialogState {
  mode: 'purge' | 'empty' | 'restore' | 'problems' | 'outcome'
  /** For `restore`, each row also says what its entry comes back as and, where the entry itself is the reason, why and what to do; with `omits` it says which parts the entry comes back without. */
  rows: { id: string, name: string, locales: string[], translation?: boolean, omits?: boolean, comesBack?: TrashReturn, message?: FailureParts }[]
  total: number
  /** For `problems`: how many rows the restore ran over, and how many of them came back at all. */
  attempted: number
  restored: number
  /** For `restore`: the name of the only entry that already came back. */
  restoredName?: string
  /** For `restore`: how many entries the next question is about, which follows whatever the answer to this one is. */
  next?: number
  /** For `problems`: what to say about the restored rows that were live and came back in another state for another reason than `gaps`. */
  offline: RestoredNotice | null
  progress: { done: number, total: number } | null
  stoppable: boolean
  /** For `outcome`: how many entries were deleted and how many stayed, whether the run was stopped, and the text of the failure that ended it. */
  outcome: { purged: number, remaining: number, failure: DisplayText | null } | null
  problems: TrashProblem[]
  /** For `problems`: what to say about the required fields the restored entries leave empty. */
  gaps: RestoredNotice | null
  /** For `problems`: which restored entries hold values their choices do not offer. */
  unoffered: RestoredNotice | null
  /** For `problems`: which restored entries hold something there is no field for any more. */
  undeclared: RestoredNotice | null
  /** For `problems`: which choices of the restored entries came back as another one. */
  replaced: RestoredNotice | null
  /** For `restore`: how to keep what the rows come back without, said once for several of them. */
  fix?: string
  /** For `restore` as a job, which cannot tell beforehand: entries with empty required fields come back as drafts. */
  emptyNote: boolean
  /** For `restore`: why the job was not created. */
  startFailure: StartFailure | null
  finished: boolean
}

function dialogState(mode: TrashDialogState['mode'], init: Partial<TrashDialogState> = {}): TrashDialogState {
  return { mode, rows: [], total: 0, attempted: 0, restored: 0, offline: null, progress: null, stoppable: false, outcome: null, problems: [], gaps: null, unoffered: null, undeclared: null, replaced: null, emptyNote: false, startFailure: null, finished: false, ...init }
}

/** The trash of one collection: a page of rows, a selection, restoring at once, many rows as a job of the server, and deleting for good after a dialog. A restore that a row's path, unique value or references refuse is reported in a dialog; the rest still come back. `onSettled` runs once an action is over and its dialog closed, so the view can put focus back. */
export function useCollectionTrash(collection: Ref<string>, opts: { onSettled?: () => void, fields?: Ref<Record<string, SerializedField> | undefined>, workflow?: Ref<Workflow | undefined>, comesBack?: Ref<TrashComesBack> } = {}) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const deps = useActionDeps()
  const toasts = useToast()
  const { t, lang } = useT()
  const { blocks } = useBlocks()

  const items = ref<CollectionTrashPage['items']>([])
  const total = ref(0)
  const recordsActor = ref(false)
  const page = ref(1)
  const maxLimit = computed(() => capabilities.verbMaxLimit(collection.value, 'trash'))
  const chosenPerPage = ref(DEFAULT_PER_PAGE)
  const perPage = computed(() => clampPerPage(chosenPerPage.value, maxLimit.value))
  const loading = ref(true)
  const busy = ref(false)
  const restoring = ref(false)
  const error = ref<DisplayText | null>(null)
  const dialog = ref<TrashDialogState | null>(null)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)))
  const selection = useListSelection(computed(() => items.value))
  let pending: string[] = []
  let carry: TrashRestoreOutcome[] = []
  let questions: TrashQuestion[] = []
  let waiting: TrashQuestion[] = []
  const job = useTrashRestoreJob(collection)
  let asked: CollectionTrashPage['items'] = []
  let controller: AbortController | null = null
  let token = 0

  const canRestore = computed(() => capabilities.hasVerb(collection.value, 'restoreFromTrash'))
  const canPurge = computed(() => capabilities.hasVerb(collection.value, 'purgeTrash'))
  const canEmpty = computed(() => capabilities.hasVerb(collection.value, 'emptyTrash'))
  const untitled = () => t('common.untitled')
  const names = new Map<string, string>()
  const documents = new Map<string, string>()
  const nameOf = (id: string) => names.get(id) ?? id
  const notices = useTrashNotices(collection, { fields: opts.fields, comesBack: opts.comesBack, nameOf, documentOf: (id) => documents.get(id) })

  function remember(): void {
    for (const item of items.value) {
      names.set(item.id, trashName(item, untitled(), opts.fields?.value))
      documents.set(item.id, item.documentId)
    }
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
      if (my === token) error.value = apiErrorDisplay(t, e, t('trash.loadError'))
    } finally {
      if (my === token) loading.value = false
    }
  }

  function setPage(p: number) { page.value = p; void load() }
  function setPerPage(n: number) { chosenPerPage.value = n; page.value = 1; void load() }

  function restore(ids: string[]) {
    if (!ids.length || busy.value || !canRestore.value) return Promise.resolve()
    const chosen = items.value.filter((item) => ids.includes(item.id))
    return job.asJob(chosen) ? askJob(chosen) : runRestore(chosen.map((item) => ({ item, agreed: {} })), [])
  }

  async function restoringWhile<T>(work: Promise<T>): Promise<T> {
    busy.value = true
    restoring.value = true
    return work.finally(() => { busy.value = false; restoring.value = false })
  }

  async function askJob(chosen: CollectionTrashPage['items']) {
    remember()
    const live = await restoringWhile(job.publicOnes(chosen))
    if (!live.length) return startJob(chosen, false)
    asked = chosen
    const comesBack = opts.comesBack?.value ?? 'live'
    const rows = live.map((item) => ({ id: item.id, name: nameOf(item.id), locales: trashLocales(item), translation: item.kind === 'translation', comesBack }))
    dialog.value = dialogState('restore', { rows, total: chosen.length, emptyNote: opts.workflow?.value !== undefined && comesBack !== 'draft' })
  }

  async function startJob(chosen: CollectionTrashPage['items'], confirmed: boolean) {
    if (dialog.value) dialog.value = { ...dialog.value, startFailure: null }
    if (await restoringWhile(job.start(chosen, nameOf, confirmed))) {
      asked = []
      dialog.value = null
      selection.clear()
      opts.onSettled?.()
      return
    }
    const failure = job.failure.value
    if (dialog.value) dialog.value = { ...dialog.value, startFailure: failure }
    else if (failure !== null) toasts[failure.refused ? 'warning' : 'error'](failure.text)
  }

  async function runRestore(requests: readonly TrashRequest[], carried: TrashRestoreOutcome[]) {
    if (!requests.length) return
    remember()
    const reported: { outcomes?: TrashRestoreOutcome[] } = {}
    const agreed = new Map(requests.map((request) => [request.item.id, request.agreed]))
    const run = () => runAction(restoreTrash, { deps, collection: collection.value, items: requests.map(({ item }) => item), agreed, fields: opts.fields?.value, blockDefinitions: blocks.value, workflow: opts.workflow?.value, refresh: load, report: (report) => { reported.outcomes = report.outcomes } })
    const preparing = preparePatterns(opts.fields?.value ?? {}, blocks.value)
    const r = await restoringWhile(preparing ? preparing.then(run) : run())
    toastUnexpected(deps, r)
    const outcomes = (r.ok ? r.result?.outcomes : undefined) ?? reported.outcomes
    if (!outcomes) {
      waiting = []
      return
    }
    for (const outcome of outcomes) if (outcome.restored) selection.selected.delete(outcome.id)
    const after = afterRestore(carried, requests, outcomes)
    const open = [...waiting, ...after.questions]
    if (!open.length) return finishRestore(after.settled)
    carry = after.settled
    ask(open)
  }

  function ask(open: readonly TrashQuestion[]) {
    ({ asked: questions, waiting } = nextQuestions(open))
    const back = carry.filter((outcome) => outcome.restored)
    dialog.value = dialogState('restore', { rows: questions.map(askedRow), total: questions.length, restored: back.length, restoredName: back.length === 1 ? nameOf(back[0]?.id ?? '') : undefined, next: waiting.length, ...sharedFix() })
  }

  function sharedFix(): Pick<TrashDialogState, 'fix'> {
    const omitted = questions.flatMap(({ outcome: { refusal, omit = [] } }) => (refusal === 'omit' ? omit : []))
    return questions.length > 1 && omitted.length > 0 ? { fix: omissionFix(t, omitted, seesServerDetail()) } : {}
  }

  function askedRow({ item, outcome, parent }: TrashQuestion): TrashDialogState['rows'][number] {
    const { id, omit = [], refusal, gaps = [] } = outcome
    const held = parent === undefined ? item : items.value.find((entry) => entry.id === id)
    if (parent !== undefined) names.set(id, `${translationName(nameOf(parent), held)} (${item.locale?.toUpperCase() ?? ''})`)
    documents.set(id, item.documentId)
    const schema = { fields: opts.fields?.value ?? {}, blocks: blocks.value }
    const row = { id, name: nameOf(id), locales: parent === undefined ? trashLocales(item) : [], translation: item.kind === 'translation' }
    if (refusal !== 'omit') return { ...row, ...trashReturn(t, outcome, opts.comesBack?.value ?? 'live', gapPlaces(gaps, null, schema, lang.value, t)) }
    const lines = omissionLines(t, lang.value, omit, held?.fields ?? null, schema)
    return { ...row, omits: true, message: { message: '', lines, ...(questions.length === 1 ? { fix: omissionFix(t, omit, seesServerDetail()) } : {}) } }
  }

  function translationName(document: string, held: CollectionTrashPage['items'][number] | undefined): string {
    const own = held === undefined ? document : trashName(held, document, opts.fields?.value)
    return own === document ? document : t('trash.translationName', { name: document, own })
  }

  function finishRestore(outcomes: TrashRestoreOutcome[]) {
    const back = restoredCount(outcomes)
    const problems = trashProblems(t, outcomes, nameOf)
    if (problems.length) {
      dialog.value = dialogState('problems', { problems, attempted: outcomes.length, restored: back, offline: notices.offline(outcomes, true), gaps: notices.gaps(outcomes, true), unoffered: notices.unoffered(outcomes, true), undeclared: notices.undeclared(outcomes, true), replaced: notices.replaced(outcomes, true), finished: true })
      return
    }
    const notice = notices.gaps(outcomes, false) ?? notices.offline(outcomes, false)
    const changed = [notices.unoffered(outcomes, false), notices.undeclared(outcomes, false), notices.replaced(outcomes, false)].filter((found) => found !== null)
    if (notice || changed.length) {
      const back = notice ?? { message: liveCount(outcomes) > 0 ? liveText(outcomes) : `${restoredText(outcomes)}.` }
      toasts.warning(joinTexts([back, ...changed]), 0)
      opts.onSettled?.()
      return
    }
    if (liveCount(outcomes) > 0) toasts.success(liveText(outcomes))
    else if (back > 0) toasts.success(restoredText(outcomes))
    opts.onSettled?.()
  }

  function restoredText(outcomes: TrashRestoreOutcome[]): string {
    const back = restoredCount(outcomes)
    if (back === 1 && outcomes.every((outcome) => !outcome.restored || outcome.kind === 'translation')) return t('trash.restoredTranslation')
    return back === 1 ? t('trash.restored') : t('trash.restoredPlural', { n: back })
  }

  function liveText(outcomes: TrashRestoreOutcome[]): string {
    const back = restoredCount(outcomes)
    if (back > 1) return t('trash.restoredLivePlural', { n: back, live: liveCount(outcomes) })
    return outcomes.some((outcome) => outcome.restored && outcome.kind === 'translation') ? t('trash.restoredLiveTranslation') : t('trash.restoredLive')
  }

  function askPurge(ids: string[]) {
    if (!ids.length || !canPurge.value) return
    remember()
    pending = ids
    const rows = ids.flatMap((id) => {
      const item = items.value.find((entry) => entry.id === id)
      return item ? [{ id, name: trashName(item, untitled(), opts.fields?.value), locales: trashLocales(item) }] : []
    })
    dialog.value = dialogState('purge', { rows, total: rows.length })
  }

  function askEmpty() {
    if (!canEmpty.value || !total.value) return
    dialog.value = dialogState('empty', { total: total.value })
  }

  function onProgress(done: number, all: number) {
    if (dialog.value) dialog.value = { ...dialog.value, progress: { done, total: all }, stoppable: all - done > TRASH_BLOCK_SIZE }
  }

  async function confirm() {
    const current = dialog.value
    if (!current || current.finished || current.mode === 'problems' || current.mode === 'outcome' || busy.value) return
    if (current.mode === 'restore') {
      if (asked.length) return startJob(asked, true)
      dialog.value = null
      const settled = agreedTo(carry, questions)
      carry = []
      await runRestore(questions, settled)
      return
    }
    busy.value = true
    const purging = current.mode === 'purge'
    controller = purging ? new AbortController() : null
    const entries = purging ? pending.length : current.total
    dialog.value = { ...current, progress: purging ? { done: 0, total: entries } : null, stoppable: purging && inBlocks(pending, TRASH_BLOCK_SIZE).length > 1 }
    const reported: { report?: TrashPurgeReport } = {}
    const report = (rep: TrashPurgeReport) => { reported.report = rep }
    const r = purging
      ? await runAction(purgeTrash, { deps, collection: collection.value, ids: pending, refresh: load, signal: controller?.signal, onProgress, report })
      : await runAction(emptyCollectionTrash, { deps, collection: collection.value, refresh: load, report })
    controller = null
    toastUnexpected(deps, r)
    busy.value = false
    const outcome = (r.ok ? r.result : undefined) ?? reported.report
    if (outcome) settle(outcome, entries)
  }

  function settle(report: TrashPurgeReport, entries: number) {
    if (report.failure !== null || report.cancelled) {
      dialog.value = dialogState('outcome', { total: entries, outcome: { purged: report.purged, remaining: Math.max(0, entries - report.purged - report.skipped), failure: report.failure }, finished: true })
      return
    }
    if (report.purged > 0) toasts.success(report.purged === 1 ? t('trash.purged') : t('trash.purgedPlural', { n: report.purged }))
    dialog.value = null
    opts.onSettled?.()
  }

  function cancel() {
    if (busy.value) {
      if (dialog.value?.stoppable) controller?.abort()
      return
    }
    asked = []
    if (waiting.length) {
      const next = waiting
      waiting = []
      dialog.value = null
      void nextTick(() => { ask(next) })
      return
    }
    const settled = dialog.value?.finished === true
    const done = dialog.value?.mode === 'restore' ? carry : []
    carry = []
    dialog.value = null
    if (done.length) {
      finishRestore(done)
      return
    }
    if (settled) opts.onSettled?.()
  }

  onMounted(load)
  useJobReload({ collection: () => collection.value, holding: () => busy.value || dialog.value !== null || selection.selected.size > 0, reload: async () => { await load(); return true } })

  return {
    items, total, recordsActor, page, perPage, maxLimit, totalPages, loading, busy, restoring, error, dialog, selection,
    canRestore, canPurge, canEmpty, load, setPage, setPerPage, restore, askPurge, askEmpty, confirm, cancel,
  }
}
