import { computed, ref, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { runAction } from '#kestrel-core/app/utils/actions'
import { deleteItems, type DeleteItemsResult } from '../actions/media'
import { needsWarning, withUse, type DeletePrecheck } from '../actions/mediaPrecheck'
import { inBlocks } from '../utils/in-blocks'
import { trashItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import type { ActionDeps, BusyPort, RefreshPort } from '../actions/types'
import { withDetail } from '../utils/api-failure'
import { withMessage } from '../utils/display-text'
import { folderSubtreeTotals } from '../utils/library'
import { bySort, countMessage } from '../utils/count-message'
import { pauseText } from '../utils/server-pause'
import {
  copyFailedMessages,
  countIsKnown,
  deleteProblems,
  goneIds,
  hasProblems,
  holdsMore,
  itemCountLabel,
  removalState,
  reportProblems,
  splitByRefusal,
  staysFull,
  toldUses,
  trashOutcome,
  uniquePages,
  withTold,
  type RemovalDialogState,
  type RemovalEntry,
  type RemovalFolder,
  type TrashOutcome,
} from '../utils/media-removal'
import { originalSrc } from '../utils/media-src'
import { resolveFileTargets, type OpItem } from '../utils/ops'
import { notifyMediaRemoved } from './useMediaChanges'
import { useMediaJobs } from './useMediaJobs'
import { useMediaPrecheck } from './useMediaPrecheck'
import { useMediaUndo } from './useMediaUndo'
import { usePauseRetry } from './usePauseRetry'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

export interface UseMediaBulkActionsOptions {
  deps: () => ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  files: Ref<MediaItem[]>
  /** The chosen files the library does not show. */
  elsewhere?: () => readonly MediaItem[]
  folderCounts: Ref<Map<string, number>>
  canDeleteTargets: (targets: OpItem[]) => boolean
  /** Offer the undo inside the view instead of in a toast. */
  inlineUndo?: boolean
  /** Called with the file ids that left the library, the files of removed folders included. */
  onRemoved?: (fileIds: string[]) => void
  /** Called with the file ids the server now deletes as a job. */
  onStarted?: (fileIds: string[]) => void
  /** Called once a removal is over with nothing left to report, after its dialog closed if it had one. */
  onSettled?: () => void
  /** Called with the file ids an undo offered here brought back, once the views reloaded. */
  onRestored?: (fileIds: readonly string[]) => void
  onDeletedFromViewer: () => void
}

type Problems = Pick<RemovalDialogState, 'failures' | 'skipped' | 'cancelled'> &
  Partial<Pick<RemovalDialogState, 'outcome' | 'sharedRequestId'>>

const fileIdsOf = (items: OpItem[]) => items.flatMap((item) => (item.type === 'file' ? [item.id] : []))
const folderPathsOf = (items: OpItem[]) => items.flatMap((item) => (item.type === 'folder' ? [item.path] : []))
const entryOf = (file: MediaItem, refs: RemovalEntry['refs'] = []): RemovalEntry => ({
  id: file.id,
  name: file.filename,
  path: originalSrc(file),
  contentType: file.contentType,
  refs,
})
const isBelow = (file: MediaItem, paths: readonly string[]) =>
  paths.some((p) => file.folder === p || file.folder.startsWith(`${p}/`))

/** Removing media from the library and the picker. With the trash composed on the site, files and folders move there at once with an undo; a dialog comes first only when a file is in use, its use could not be checked, or the library does not show all of the files. Without the trash, a dialog confirms the final delete, which for many files is a job of the server; `startFailure` says why the server did not start it. A run in a dialog can be stopped between requests, so Stop is offered only while another request is left to send. Every item is reported: removed ones leave the listing, failed ones stay and stay selected, and one already gone counts as removed and opens no report by itself. When a move ends in the dialog with something left to report, its undo waits in that dialog and goes to the usual toast or notice once the dialog closes. A final delete cannot be confirmed while the contents of the folders are read and the use is checked, reads those contents again once confirmed and asks anew when they hold more than it counted, sends only the files the server does not say it would refuse, each with the number of entries it was said to be used by, and reports the rest as kept. Only the latest request's reference check counts. */
export function useMediaBulkActions(opts: UseMediaBulkActionsOptions) {
  const { schema } = useSchema()
  const { t, lang } = useT()
  const jobs = useMediaJobs()
  const { tracksUse, precheck: lookup } = useMediaPrecheck(opts.deps)
  const undo = useMediaUndo({ inline: opts.inlineUndo === true, onRestored: (ids) => opts.onRestored?.(ids) })

  const trashing = computed(() => schema.value?.mediaTrash === true)
  const state = ref<RemovalDialogState | null>(null)
  let targets: OpItem[] = []
  let listed: MediaItem[] = []
  let below: MediaItem[] = []
  let entries: RemovalEntry[] = []
  let fromViewer = false
  let controller: AbortController | null = null
  let request = 0
  let told: ReadonlyMap<string, number> = new Map()

  const known = () => [...opts.files.value, ...(opts.elsewhere?.() ?? [])]
  const nameOf = (id: string) =>
    entries.find((e) => e.id === id)?.name ?? known().find((f) => f.id === id)?.filename ?? id
  const refsOf = (id: string) => entries.find((e) => e.id === id)?.refs ?? []
  const isRefused = (id: string) => entries.find((e) => e.id === id)?.refused === true
  function foldersOf(report: DeletePrecheck | null): RemovalFolder[] {
    const known = new Map(entries.map((entry) => [entry.id, entry]))
    const totals = folderSubtreeTotals(opts.folderCounts.value)
    const paths = report?.folders ?? [...opts.folderCounts.value.keys()]
    return folderPathsOf(targets).map((path) => {
      const inside = below.filter((f) => isBelow(f, [path]))
      const folders = paths.filter((key) => key.startsWith(`${path}/`))
      const refs = uniquePages(inside.flatMap((f) => refsOf(f.id)))
      const hidden = Math.max(0, ...inside.map((f) => known.get(f.id)?.hidden ?? 0))
      const row = withTold(
        {
          path,
          files: totals.get(path) ?? 0,
          holdsFolders: folders.length > 0,
          refs,
          uses: refs.length + hidden,
          hidden,
          blocked: inside.some((f) => isRefused(f.id)),
        },
        told.get(path),
      )
      return report?.read ? { ...row, files: inside.length, contents: [...inside.map((f) => f.id), ...folders] } : row
    })
  }
  function counts() {
    const hidden = new Set(opts.elsewhere?.().map(({ id }) => id))
    const files = fileIdsOf(targets)
    return {
      files: files.length,
      folders: folderPathsOf(targets).length,
      elsewhere: files.filter((id) => hidden.has(id)).length,
    }
  }

  const precheck = (listFolders: boolean, background?: boolean) =>
    lookup({ fileIds: fileIdsOf(targets), folderPaths: folderPathsOf(targets), listFolders }, background)

  function withReferences(report: DeletePrecheck): RemovalEntry[] {
    const seen = new Set(listed.map((f) => f.id))
    below = report.folderFiles.filter((f) => !seen.has(f.id))
    const used = (f: MediaItem): RemovalEntry =>
      withTold({ ...entryOf(f, report.references.get(f.id) ?? []), ...withUse(report, f.id) }, told.get(f.id))
    return [...listed.map(used), ...below.map((f) => ({ ...used(f), inFolder: true }))]
  }

  async function askRemove(
    items: OpItem[],
    origin: 'menu' | 'viewer' = 'menu',
    named: ReadonlyMap<string, number> = new Map(),
  ) {
    if (!items.length || !opts.canDeleteTargets(items) || opts.ops.busy()) return
    told = named
    const my = ++request
    opts.ops.setError?.(null)
    jobs.failure.value = null
    undo.clearOffer()
    fromViewer = origin === 'viewer'
    targets = items
    listed = resolveFileTargets(items, known())
    below = []
    entries = listed.map((f) => entryOf(f))
    const checking = tracksUse() || folderPathsOf(items).length > 0
    if (!trashing.value) {
      state.value = removalState('delete', { ...counts(), entries, folderRows: foldersOf(null), checking })
      const report = await precheck(true)
      if (my !== request) return
      entries = withReferences(report)
      if (state.value?.mode === 'delete') state.value = { ...state.value, ...deleteFacts(report), checking: false }
      return
    }
    const asks = counts().elsewhere > 0
    if (asks) state.value = removalState('trash', { ...counts(), entries, folderRows: foldersOf(null), checking })
    else opts.ops.setBusy(true)
    const report = await precheck(asks).finally(() => {
      if (!asks) opts.ops.setBusy(false)
    })
    if (my !== request) return
    entries = withReferences(report)
    if (!needsWarning(report) && !asks) {
      await moveToTrash()
      return
    }
    state.value = removalState('trash', { ...counts(), entries, folderRows: foldersOf(report), ...movingFacts(report) })
  }

  async function again(ids: string[]) {
    const left = targets.filter((item) => ids.includes(item.type === 'file' ? item.id : item.path))
    const origin = fromViewer ? 'viewer' : 'menu'
    const named = toldUses(state.value?.skipped ?? [])
    close()
    await askRemove(left, origin, named)
  }

  function checkOf({ failure, read, tracked, checked, unchecked, pause }: DeletePrecheck) {
    const checkFailure =
      failure !== null && !read && tracked
        ? withMessage(failure, (message) => `${message} ${t('media.remove.unverifiedPlural')}`)
        : failure
    return {
      unverified: failure !== null || (tracked && !checked && entries.some((entry) => entry.uses === undefined)),
      unchecked,
      checkFailure,
      pause,
    }
  }

  function movingFacts(report: DeletePrecheck): Partial<RemovalDialogState> {
    const found = checkOf(report)
    if (!report.pause) return { ...found, pause: null }
    const { files, folders } = counts()
    return {
      ...found,
      pause: null,
      checkFailure: `${countMessage(t, 'media.remove.unverified', folders ? 2 : files)} ${pauseText(t, report.pause, true).message}`,
    }
  }

  function deleteFacts(report: DeletePrecheck): Partial<RemovalDialogState> {
    const folderRows = foldersOf(report)
    const deletable = splitByRefusal(listed, isRefused).free.length
    return {
      entries,
      folderRows,
      deletable,
      deletableFolders: folderRows.filter((f) => !f.blocked).length,
      undecided: listed.some((f) => report.undecided.has(f.id)),
      inTab: jobs.staysInTab('delete', deletable),
      ...checkOf(report),
    }
  }

  async function holdsWhatWasNamed(named: RemovalDialogState, ticked: boolean): Promise<boolean> {
    const my = request
    state.value = { ...named, rechecking: true, recheckFailure: null }
    const report = await precheck(true)
    if (my !== request) return false
    if (!report.read || (report.failure !== null && !named.unverified)) {
      state.value = {
        ...named,
        recheckFailure: withMessage(report.failure ?? '', (message) =>
          withDetail(t, t('media.remove.title.none'), message),
        ),
      }
      return false
    }
    const own = entries.filter((e) => !e.inFolder)
    entries = withReferences(report)
    if (holdsMore(named.folderRows, foldersOf(report))) {
      state.value = {
        ...named,
        ...deleteFacts(report),
        recheckFailure: null,
        changed: named.changed + 1,
        ticked,
        lateRead: named.folderRows.some((folder) => folder.contents === undefined),
      }
      return false
    }
    entries = [...own, ...entries.filter((e) => e.inFolder)]
    state.value = { ...named, recheckFailure: null }
    return true
  }

  function onProgress(done: number, total: number) {
    if (state.value && total > 1)
      state.value = { ...state.value, progress: { done, total }, stoppable: done < total - 1 }
  }

  function startRun(requests: number): AbortSignal {
    const run = new AbortController()
    controller = run
    if (state.value) state.value = { ...state.value, stoppable: requests > 1 }
    return run.signal
  }

  async function moveToTrash() {
    const deps = opts.deps()
    const before = new Map(opts.folderCounts.value)
    const reported: { report?: BulkReport } = {}
    const signal = startRun(inBlocks(fileIdsOf(targets)).length + folderPathsOf(targets).length)
    opts.ops.setBusy(true)
    const r = await runAction(trashItems, {
      deps,
      fileIds: fileIdsOf(targets),
      folderPaths: folderPathsOf(targets),
      refresh: opts.refresh,
      signal,
      onProgress,
      report: (report) => {
        reported.report = report
      },
    }).finally(() => {
      opts.ops.setBusy(false)
      controller = null
    })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (!report) return
    removed([...report.done, ...goneIds(report)])
    const problems = reportProblems(t, report, nameOf, refsOf)
    const left = hasProblems(problems)
    const outcome = trashOutcome(targets, report, before)
    if (outcome.moved || outcome.emptied)
      undo.offer(trashMessage(outcome), outcome.undoIds, new Map(entries.map((e) => [e.id, e.name])), { hold: left })
    undo.say(copyFailedMessages(t, report, nameOf, 'trash'), undefined, new Map(entries.map((e) => [e.id, e.name])))
    const counted = countIsKnown(report.done.length, report.failed)
      ? { done: outcome.moved + outcome.emptied, total: targets.length }
      : null
    finish(left ? { ...problems, outcome: counted } : null, 'trash')
  }

  function trashMessage({ moved, emptied, folders = 0, inFolders }: TrashOutcome): string {
    const files = moved - folders
    const targetsText = countMessage(
      t,
      bySort(files, folders, {
        files: 'media.trash.moved',
        folders: 'media.trash.movedFolders',
        items: 'media.trash.movedItems',
      }),
      moved,
    )
    const movedText = inFolders
      ? t(files ? 'media.trash.movedInsideItems' : 'media.trash.movedInside', {
          moved: targetsText,
          files: itemCountLabel(t, inFolders, 0),
        })
      : targetsText
    const emptiedText = countMessage(t, 'media.trash.emptied', emptied)
    if (moved && emptied) return t('media.trash.summary', { moved: movedText, emptied: emptiedText })
    return moved ? movedText : emptiedText
  }

  async function deleteForGood(recursive: boolean) {
    const deps = opts.deps()
    const reported: { result?: DeleteItemsResult } = {}
    const { free: unused, refused: inUse } = splitByRefusal(listed, isRefused)
    const folderRows = state.value?.folderRows ?? []
    const usedFolders = folderRows.filter((f) => f.blocked)
    const fullFolders = folderRows.filter((f) => !f.blocked && staysFull(f, recursive))
    const folderPaths = folderPathsOf(targets).filter(
      (path) => ![...usedFolders, ...fullFolders].some((f) => f.path === path),
    )
    if (!unused.length && !folderPaths.length) return
    const agreed = new Map(
      [
        ...entries.map(({ id, uses = 0 }): [string, number] => [id, uses]),
        ...folderRows.map(({ path, uses = 0 }): [string, number] => [path, uses]),
      ].filter(([, uses]) => uses > 0),
    )
    const started = jobs.purge(unused.map((file) => ({ ...file, breakReferences: agreed.get(file.id) })))
    if (started !== null) {
      opts.ops.setBusy(true)
      if (!(await started.finally(() => opts.ops.setBusy(false)))) return
      opts.onStarted?.(unused.map(({ id }) => id))
      if (!folderPaths.length) {
        settle()
        return
      }
    }
    const files = started === null ? unused : []
    const signal = startRun(files.length + folderPaths.length)
    const r = await runAction(deleteItems, {
      deps,
      files,
      folderPaths,
      recursive,
      agreed,
      confirmed: true,
      ops: opts.ops,
      refresh: opts.refresh,
      signal,
      onProgress,
      report: (result) => {
        reported.result = result
      },
    }).finally(() => {
      controller = null
    })
    toastUnexpected(deps, r)
    const result = reported.result
    if (!result) return
    const removedFolders = result.folders.results.filter((item) => item.ok).map((item) => item.id)
    const gone = [
      ...result.files.results.filter((item) => item.ok).map((item) => item.id),
      ...below.filter((f) => isBelow(f, removedFolders)).map((f) => f.id),
    ]
    removed(gone)
    const problems = deleteProblems(t, result, nameOf, { lang: lang.value, agreed })
    const referenced = t('media.trash.reason.referenced')
    const kept = [
      ...inUse.map((f) => ({ id: f.id, name: f.filename, reason: referenced, refs: uniquePages(refsOf(f.id)) })),
      ...usedFolders.map((f) => ({ id: f.path, name: f.path, reason: referenced, refs: f.refs })),
      ...fullFolders.map((f) => ({ id: f.path, name: f.path, reason: t('reason.media.not-empty') })),
    ]
    const cancelled = result.files.cancelled === true || result.folders.cancelled === true
    const tried = new Set([...result.files.results, ...result.folders.results].map((item) => item.id))
    const notReached = cancelled
      ? [
          ...files.map((f) => ({ id: f.id, name: f.filename })),
          ...folderPaths.map((path) => ({ id: path, name: path })),
        ]
          .filter((item) => !tried.has(item.id))
          .map((item) => ({ ...item, reason: t('media.remove.notReached') }))
      : []
    const left = problems.failures.length > 0 || problems.skipped.length > 0 || cancelled
    const done = result.files.succeeded + result.folders.succeeded
    const failed = [...result.files.results, ...result.folders.results].filter((item) => !item.ok)
    const outcome = countIsKnown(done, failed)
      ? { done, total: files.length + inUse.length + folderPathsOf(targets).length }
      : null
    finish(
      left
        ? { failures: problems.failures, skipped: [...problems.skipped, ...kept, ...notReached], cancelled, outcome }
        : null,
      'delete',
    )
  }

  function removed(fileIds: string[]) {
    if (!fileIds.length) return
    opts.onRemoved?.(fileIds)
    void notifyMediaRemoved(fileIds)
  }

  function finish(problems: Problems | null, mode: RemovalDialogState['mode']) {
    if (problems) {
      state.value = {
        ...(state.value ?? removalState(mode, { ...counts(), entries, folderRows: foldersOf(null) })),
        ...problems,
        progress: null,
        stoppable: false,
        finished: true,
      }
      return
    }
    settle()
  }

  function settle() {
    const viewer = fromViewer
    close()
    if (viewer) opts.onDeletedFromViewer()
    else opts.onSettled?.()
  }

  async function recheck(background?: boolean) {
    const current = state.value
    if (!current?.pause || current.finished || current.checking || current.rechecking || opts.ops.busy()) return
    const my = request
    const report = await precheck(true, background)
    if (my !== request || state.value?.pause !== current.pause) return
    entries = withReferences(report)
    state.value = { ...state.value, ...deleteFacts(report) }
  }

  async function confirm(recursive: boolean) {
    const current = state.value
    if (!current || current.finished || current.checking || current.rechecking || current.pause || opts.ops.busy())
      return
    if (current.mode === 'trash') await moveToTrash()
    else if (current.mode === 'delete' && (current.folders === 0 || (await holdsWhatWasNamed(current, recursive))))
      await deleteForGood(recursive)
  }

  function cancel() {
    if (controller) {
      if (state.value?.stoppable) controller.abort()
      return
    }
    const finished = state.value?.finished === true
    const settles = finished && !fromViewer
    close()
    if (settles) opts.onSettled?.()
    if (finished) undo.release()
  }

  function undoHeld() {
    if (!state.value?.finished || !undo.held.value) return
    settle()
    undo.runHeld()
  }

  function close() {
    request++
    state.value = null
    targets = []
    listed = []
    below = []
    entries = []
    fromViewer = false
  }

  usePauseRetry(() => (state.value?.finished ? null : (state.value?.pause ?? null)), recheck)

  return {
    state,
    startFailure: jobs.failure,
    open: computed(() => state.value !== null),
    askRemove,
    again,
    recheck,
    confirm,
    cancel,
    undoHeld,
    heldUndo: undo.held,
    undoNotice: undo.notice,
    dismissUndo: undo.dismiss,
  }
}
