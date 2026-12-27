import { joinTexts, type DisplayText } from '../utils/display-text'
import { preparePatterns } from './usePatternEngine'
import { computed, nextTick, onMounted, ref, type Ref } from 'vue'
import type { CollectionTrashPage } from '#kestrel-admin/types/api'
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { DEFAULT_PER_PAGE, clampPerPage } from '#kestrel-admin/utils/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import { restoreTrash, type TrashRestoreOutcome } from '../actions/collectionTrash'
import { toastUnexpected } from '../actions/steps/notify'
import { apiErrorDisplay } from '../utils/api-failure'
import { gapPlaces } from '../utils/gap-places'
import {
  liveCount,
  restoredCount,
  type TrashComesBack,
  trashProblems,
  trashLocales,
  trashName,
} from '../utils/collection-trash'
import { seesServerDetail } from '../utils/reason-text'
import { trashReturn } from '../utils/trash-draft'
import { dialogState, type TrashDialogState } from '../utils/trash-dialog'
import { omissionFix, omissionLines } from '../utils/trash-omissions'
import { afterRestore, agreedTo, nextQuestions, type TrashQuestion, type TrashRequest } from '../utils/trash-questions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useJobReload } from '#kestrel-admin/composables/useJobReload'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { useTrashFollowUp, type TrashMore } from '#kestrel-admin/composables/useTrashFollowUp'
import { useTrashPurge } from '#kestrel-admin/composables/useTrashPurge'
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
      count.value = (
        await api<CollectionTrashPage>(capabilities.verbRoute(collection.value, 'trash'), {
          query: { limit: 1 },
          background,
        })
      ).total
    } catch {
      count.value = null
    }
  }

  onMounted(() => {
    void refresh()
  })
  return { count, refresh }
}

/** The trash of one collection: a page of rows, a selection, restoring at once, many rows as a job of the server, and deleting for good after a dialog. A restore that a row's path, unique value or references refuse is reported in a dialog; the rest still come back. `onSettled` runs once an action is over and its dialog closed, so the view can put focus back. */
export function useCollectionTrash(
  collection: Ref<string>,
  opts: {
    onSettled?: () => void
    fields?: Ref<Record<string, SerializedField> | undefined>
    workflow?: Ref<Workflow | undefined>
    comesBack?: Ref<TrashComesBack>
  } = {},
) {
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
  let carry: TrashRestoreOutcome[] = []
  let questions: TrashQuestion[] = []
  let waiting: TrashQuestion[] = []
  const job = useTrashRestoreJob(collection)
  let asked: CollectionTrashPage['items'] = []
  let token = 0
  let left: Promise<TrashMore | null> | null = null
  let offering = false

  const canRestore = computed(() => capabilities.hasVerb(collection.value, 'restoreFromTrash'))
  const canPurge = computed(() => capabilities.hasVerb(collection.value, 'purgeTrash'))
  const canEmpty = computed(() => capabilities.hasVerb(collection.value, 'emptyTrash'))
  const untitled = () => t('common.untitled')
  const names = new Map<string, string>()
  const documents = new Map<string, string>()
  const offeredNames = new Map<string, string>()
  const nameOf = (id: string) => offeredNames.get(id) ?? names.get(id) ?? id
  const notices = useTrashNotices(collection, {
    fields: opts.fields,
    comesBack: opts.comesBack,
    nameOf,
    documentOf: (id) => documents.get(id),
  })

  const followUp = useTrashFollowUp(collection, opts.fields, nameOf)
  const purge = useTrashPurge(collection, {
    items,
    total,
    error,
    dialog,
    busy,
    canPurge,
    followUp,
    nameOf,
    remember,
    load,
    onSettled: () => opts.onSettled?.(),
    unread,
  })
  const inUse = ref<ReadonlySet<string>>(new Set())

  function remember(found: CollectionTrashPage['items'] = []): void {
    for (const item of [...items.value, ...found]) {
      names.set(item.id, trashName(item, untitled(), opts.fields?.value))
      documents.set(item.id, item.documentId)
    }
  }

  async function markUsed(my: number) {
    const uses = followUp.tracksUse() ? await followUp.usesOf(items.value) : null
    if (my === token)
      inUse.value = new Set(
        items.value
          .filter((item) => item.kind === 'document' && (uses?.get(item.documentId)?.total ?? 0) > 0)
          .map((item) => item.id),
      )
  }

  function unread(e: unknown) {
    dialog.value = null
    error.value = apiErrorDisplay(t, e, t('trash.loadError'))
    opts.onSettled?.()
  }

  async function load() {
    const my = ++token
    loading.value = true
    error.value = null
    try {
      const res = await api<CollectionTrashPage>(capabilities.verbRoute(collection.value, 'trash'), {
        query: { limit: perPage.value, offset: (page.value - 1) * perPage.value },
      })
      if (my !== token) return
      items.value = res.items
      total.value = res.total
      recordsActor.value = res.recordsActor
      void markUsed(my)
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

  function setPage(p: number) {
    page.value = p
    void load()
  }
  function setPerPage(n: number) {
    chosenPerPage.value = n
    page.value = 1
    void load()
  }

  function restore(ids: string[]) {
    if (!ids.length || busy.value || !canRestore.value) return Promise.resolve()
    offeredNames.clear()
    const chosen = items.value.filter((item) => ids.includes(item.id))
    return job.asJob(chosen)
      ? askJob(chosen)
      : runRestore(
          chosen.map((item) => ({ item, agreed: {} })),
          [],
        )
  }

  async function restoringWhile<T>(work: Promise<T>): Promise<T> {
    busy.value = true
    restoring.value = true
    return work.finally(() => {
      busy.value = false
      restoring.value = false
    })
  }

  async function askJob(chosen: CollectionTrashPage['items']) {
    remember()
    const live = await restoringWhile(job.publicOnes(chosen))
    if (!live.length) return startJob(chosen, false)
    asked = chosen
    const comesBack = opts.comesBack?.value ?? 'live'
    const rows = live.map((item) => ({
      id: item.id,
      name: nameOf(item.id),
      locales: trashLocales(item),
      translation: item.kind === 'translation',
      comesBack,
    }))
    dialog.value = dialogState('restore', {
      rows,
      total: chosen.length,
      emptyNote: opts.workflow?.value !== undefined && comesBack !== 'draft',
    })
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
    const run = () =>
      runAction(restoreTrash, {
        deps,
        collection: collection.value,
        items: requests.map(({ item }) => item),
        agreed,
        fields: opts.fields?.value,
        blockDefinitions: blocks.value,
        workflow: opts.workflow?.value,
        refresh: load,
        report: (report) => {
          reported.outcomes = report.outcomes
        },
      })
    const preparing = preparePatterns(opts.fields?.value ?? {}, blocks.value)
    const r = await restoringWhile(preparing ? preparing.then(run) : run())
    toastUnexpected(deps, r)
    const outcomes = (r.ok ? r.result?.outcomes : undefined) ?? reported.outcomes
    if (!outcomes) {
      waiting = []
      if (offering) settle()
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
    ;({ asked: questions, waiting } = nextQuestions(open))
    const back = carry.filter((outcome) => outcome.restored)
    dialog.value = dialogState('restore', {
      rows: questions.map(askedRow),
      total: questions.length,
      restored: back.length,
      restoredName: back.length === 1 ? nameOf(back[0]?.id ?? '') : undefined,
      next: waiting.length,
      ...sharedFix(),
    })
  }

  function sharedFix(): Pick<TrashDialogState, 'fix'> {
    const omitted = questions.flatMap(({ outcome: { refusal, omit = [] } }) => (refusal === 'omit' ? omit : []))
    return questions.length > 1 && omitted.length > 0 ? { fix: omissionFix(t, omitted, seesServerDetail()) } : {}
  }

  function askedRow({ item, outcome, parent }: TrashQuestion): TrashDialogState['rows'][number] {
    const { id, omit = [], refusal, gaps = [] } = outcome
    const held = parent === undefined ? item : items.value.find((entry) => entry.id === id)
    if (parent !== undefined)
      names.set(id, `${translationName(nameOf(parent), held)} (${item.locale?.toUpperCase() ?? ''})`)
    documents.set(id, item.documentId)
    const schema = { fields: opts.fields?.value ?? {}, blocks: blocks.value }
    const row = {
      id,
      name: nameOf(id),
      locales: parent === undefined ? trashLocales(item) : [],
      translation: item.kind === 'translation',
    }
    if (refusal !== 'omit')
      return {
        ...row,
        ...trashReturn(t, outcome, opts.comesBack?.value ?? 'live', gapPlaces(gaps, null, schema, lang.value, t)),
      }
    const lines = omissionLines(t, lang.value, omit, held?.fields ?? null, schema)
    return {
      ...row,
      omits: true,
      message: {
        message: '',
        lines,
        ...(questions.length === 1 ? { fix: omissionFix(t, omit, seesServerDetail()) } : {}),
      },
    }
  }

  function translationName(document: string, held: CollectionTrashPage['items'][number] | undefined): string {
    const own = held === undefined ? document : trashName(held, document, opts.fields?.value)
    return own === document ? document : t('trash.translationName', { name: document, own })
  }

  function finishRestore(outcomes: TrashRestoreOutcome[]) {
    offering = false
    left = followUp
      .moreOf(outcomes, (id) => documents.get(id))
      .catch((e: unknown) => {
        toasts.warning(apiErrorDisplay(t, e, t('trash.more.unread')), 0)
        return null
      })
    if (say(outcomes)) void offerLeft()
  }

  function settle() {
    offering = false
    opts.onSettled?.()
  }

  async function offerLeft() {
    const more = await left
    left = null
    if (more === null) opts.onSettled?.()
    else dialog.value = dialogState('more', { more })
  }

  async function restoreLeft(more: TrashMore) {
    dialog.value = null
    offering = true
    await restoringWhile(followUp.restoreFiles(more))
    const ids = more.restorable.translations
    if (ids.length === 0) return settle()
    const found = await restoringWhile(followUp.rowsOf(ids, items.value)).catch(unread)
    if (found === undefined) return
    if (found.length === 0) return settle()
    remember(found)
    for (const row of more.translations) offeredNames.set(row.id, row.name)
    await runRestore(
      found.map((item) => ({ item, agreed: {} })),
      [],
    )
  }

  function say(outcomes: TrashRestoreOutcome[]): boolean {
    const back = restoredCount(outcomes)
    const problems = trashProblems(t, outcomes, nameOf)
    if (problems.length) {
      dialog.value = dialogState('problems', {
        problems,
        attempted: outcomes.length,
        restored: back,
        offline: notices.offline(outcomes, true),
        gaps: notices.gaps(outcomes, true),
        unoffered: notices.unoffered(outcomes, true),
        undeclared: notices.undeclared(outcomes, true),
        replaced: notices.replaced(outcomes, true),
        finished: true,
      })
      return false
    }
    const notice = notices.gaps(outcomes, false) ?? notices.offline(outcomes, false)
    const changed = [
      notices.unoffered(outcomes, false),
      notices.undeclared(outcomes, false),
      notices.replaced(outcomes, false),
    ].filter((found) => found !== null)
    if (notice || changed.length) {
      const back = notice ?? { message: liveCount(outcomes) > 0 ? liveText(outcomes) : `${restoredText(outcomes)}.` }
      toasts.warning(joinTexts([back, ...changed]), 0)
      return true
    }
    if (liveCount(outcomes) > 0) toasts.success(liveText(outcomes))
    else if (back > 0) toasts.success(restoredText(outcomes))
    return true
  }

  function restoredText(outcomes: TrashRestoreOutcome[]): string {
    const back = restoredCount(outcomes)
    if (back === 1 && outcomes.every((outcome) => !outcome.restored || outcome.kind === 'translation'))
      return t('trash.restoredTranslation')
    return back === 1 ? t('trash.restored') : t('trash.restoredPlural', { n: back })
  }

  function liveText(outcomes: TrashRestoreOutcome[]): string {
    const back = restoredCount(outcomes)
    if (back > 1) return t('trash.restoredLivePlural', { n: back, live: liveCount(outcomes) })
    return outcomes.some((outcome) => outcome.restored && outcome.kind === 'translation')
      ? t('trash.restoredLiveTranslation')
      : t('trash.restoredLive')
  }

  async function confirm() {
    const current = dialog.value
    if (!current || current.checking || current.mode === 'problems' || busy.value) return
    if (current.mode === 'outcome')
      return current.offered
        ? purge.askPurge(
            current.used.map(({ id }) => id),
            current.used,
          )
        : undefined
    if (current.mode === 'more') return current.more ? restoreLeft(current.more) : undefined
    if (current.finished) return
    if (current.mode !== 'restore') return purge.run(current)
    if (asked.length) return startJob(asked, true)
    dialog.value = null
    const settled = agreedTo(carry, questions)
    carry = []
    await runRestore(questions, settled)
  }

  function cancel() {
    if (busy.value) {
      if (dialog.value?.stoppable) purge.stop()
      return
    }
    asked = []
    if (waiting.length) {
      const next = waiting
      waiting = []
      dialog.value = null
      void nextTick(() => {
        ask(next)
      })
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
    if (left) void offerLeft()
    else if (settled || offering) settle()
  }

  onMounted(load)
  useJobReload({
    collection: () => collection.value,
    holding: () => busy.value || dialog.value !== null || selection.selected.size > 0,
    reload: async () => {
      await load()
      return true
    },
  })

  return {
    items,
    total,
    recordsActor,
    page,
    perPage,
    maxLimit,
    totalPages,
    loading,
    busy,
    restoring,
    error,
    dialog,
    selection,
    inUse,
    canRestore,
    canPurge,
    canEmpty,
    load,
    setPage,
    setPerPage,
    restore,
    restoreLeft,
    askPurge: purge.askPurge,
    askEmpty: () => {
      if (canEmpty.value) purge.askEmpty()
    },
    confirm,
    cancel,
  }
}
