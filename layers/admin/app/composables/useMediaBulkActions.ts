import { computed, ref, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { runAction } from '#kestrel-core/app/utils/actions'
import { deleteItems, type DeleteItemsResult } from '../actions/media'
import { needsWarning, previewDeleteItems, type DeletePrecheck } from '../actions/mediaPrecheck'
import { inBlocks } from '../utils/in-blocks'
import { trashItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import type { ActionDeps, BusyPort, RefreshPort } from '../actions/types'
import { folderIsEmpty } from '../utils/library'
import { countMessage } from '../utils/count-message'
import { copyFailedMessages, countIsKnown, deleteProblems, goneIds, hasProblems, removalState, reportProblems, splitByRefusal, trashOutcome, uniquePages, type RemovalDialogState, type RemovalEntry, type RemovalFolder, type TrashOutcome } from '../utils/media-removal'
import { originalSrc } from '../utils/media-src'
import { resolveFileTargets, type OpItem } from '../utils/ops'
import { notifyMediaRemoved } from './useMediaChanges'
import { useMediaJobs } from './useMediaJobs'
import { useMediaUndo } from './useMediaUndo'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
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

type Problems = Pick<RemovalDialogState, 'failures' | 'skipped' | 'cancelled'> & Partial<Pick<RemovalDialogState, 'outcome' | 'sharedRequestId'>>

const fileIdsOf = (items: OpItem[]) => items.flatMap((item) => (item.type === 'file' ? [item.id] : []))
const folderPathsOf = (items: OpItem[]) => items.flatMap((item) => (item.type === 'folder' ? [item.path] : []))
const entryOf = (file: MediaItem, refs: RemovalEntry['refs'] = []): RemovalEntry => ({ id: file.id, name: file.filename, path: originalSrc(file), contentType: file.contentType, refs })
const isBelow = (file: MediaItem, paths: readonly string[]) => paths.some((p) => file.folder === p || file.folder.startsWith(`${p}/`))

/** Removing media from the library and the picker. With the trash composed on the site, files and folders move there at once with an undo; a dialog comes first only when a file is in use, its use could not be checked, or the library does not show all of the files. Without the trash, a dialog confirms the final delete, which for many files is a job of the server; `startFailure` says why the server did not start it. A run in a dialog can be stopped between requests, so Stop is offered only while another request is left to send. Every item is reported: removed ones leave the listing, failed ones stay and stay selected, and one already gone counts as removed and opens no report by itself. When a move ends in the dialog with something left to report, its undo waits in that dialog and goes to the usual toast or notice once the dialog closes. A final delete cannot be confirmed while the check of the use runs, sends only the files the server does not say it would refuse, and reports the rest as kept. Only the latest request's reference check counts. */
export function useMediaBulkActions(opts: UseMediaBulkActionsOptions) {
  const { has: hasFeature } = useFeatures()
  const { schema } = useSchema()
  const { t } = useT()
  const jobs = useMediaJobs()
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

  const known = () => [...opts.files.value, ...(opts.elsewhere?.() ?? [])]
  const nameOf = (id: string) => entries.find((e) => e.id === id)?.name ?? known().find((f) => f.id === id)?.filename ?? id
  const refsOf = (id: string) => entries.find((e) => e.id === id)?.refs ?? []
  const isRefused = (id: string) => entries.find((e) => e.id === id)?.refused === true
  const foldersOf = (listedFolders: boolean): RemovalFolder[] => folderPathsOf(targets).map((path) => {
    const inside = below.filter((f) => isBelow(f, [path]))
    return { path, files: listedFolders ? inside.length : null, refs: uniquePages(inside.flatMap((f) => refsOf(f.id))) }
  })
  function counts() {
    const hidden = new Set(opts.elsewhere?.().map(({ id }) => id))
    const files = fileIdsOf(targets)
    return { files: files.length, folders: folderPathsOf(targets).length, elsewhere: files.filter((id) => hidden.has(id)).length }
  }

  const tracksUse = () => hasFeature('references') || schema.value?.capabilities.mediaReferrersMany !== undefined || schema.value?.capabilities.mediaReferrers !== undefined

  async function precheck(listFolders: boolean): Promise<DeletePrecheck> {
    const deps = opts.deps()
    const caps = schema.value?.capabilities
    const tracked = tracksUse()
    const r = await runAction(previewDeleteItems, { deps, fileIds: fileIdsOf(targets), folderPaths: folderPathsOf(targets), many: caps?.mediaReferrersMany, one: caps?.mediaReferrers, tracked, listFolders })
    toastUnexpected(deps, r)
    return r.ok && r.result ? r.result : { references: new Map(), refused: new Set(), undecided: new Set(), folderFiles: [], checked: false, unchecked: 0, tracked, failure: null }
  }

  function withReferences(report: DeletePrecheck): RemovalEntry[] {
    const seen = new Set(listed.map((f) => f.id))
    below = report.folderFiles.filter((f) => !seen.has(f.id))
    const used = (f: MediaItem): RemovalEntry => ({ ...entryOf(f, report.references.get(f.id) ?? []), ...(report.refused.has(f.id) ? { refused: true } : {}) })
    return [...listed.map(used), ...below.map((f) => ({ ...used(f), inFolder: true }))]
  }

  async function askRemove(items: OpItem[], origin: 'menu' | 'viewer' = 'menu') {
    if (!items.length || !opts.canDeleteTargets(items) || opts.ops.busy()) return
    const my = ++request
    opts.ops.setError?.(null)
    jobs.failure.value = null
    undo.clearOffer()
    fromViewer = origin === 'viewer'
    targets = items
    listed = resolveFileTargets(items, known())
    below = []
    entries = listed.map((f) => entryOf(f))
    if (!trashing.value) {
      const nonEmptyFolders = folderPathsOf(items).some((path) => !folderIsEmpty(path, opts.folderCounts.value))
      state.value = removalState('delete', { ...counts(), entries, nonEmptyFolders, folderRows: foldersOf(false), checking: tracksUse() })
      const report = await precheck(true)
      if (my !== request) return
      entries = withReferences(report)
      if (state.value?.mode === 'delete') {
        const folderRows = foldersOf(true)
        const deletable = splitByRefusal(listed, isRefused).free.length
        state.value = {
          ...state.value, entries, folderRows, checking: false, undecided: listed.some((f) => report.undecided.has(f.id)), deletable, deletableFolders: folderRows.filter((f) => !f.refs.length).length,
          unverified: needsWarning(report) && !report.checked, unchecked: report.unchecked, checkFailure: report.failure, inTab: jobs.staysInTab('delete', deletable),
        }
      }
      return
    }
    const asks = counts().elsewhere > 0
    if (asks) state.value = removalState('trash', { ...counts(), entries, folderRows: foldersOf(false), checking: tracksUse() })
    else opts.ops.setBusy(true)
    const report = await precheck(false).finally(() => { if (!asks) opts.ops.setBusy(false) })
    if (my !== request) return
    entries = withReferences(report)
    if (!needsWarning(report) && !asks) {
      await moveToTrash()
      return
    }
    state.value = removalState('trash', { ...counts(), entries, folderRows: foldersOf(false), unverified: needsWarning(report) && !report.checked, unchecked: report.unchecked, checkFailure: report.failure })
  }

  function onProgress(done: number, total: number) {
    if (state.value && total > 1) state.value = { ...state.value, progress: { done, total }, stoppable: done < total - 1 }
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
      deps, fileIds: fileIdsOf(targets), folderPaths: folderPathsOf(targets), refresh: opts.refresh, signal, onProgress,
      report: (report) => { reported.report = report },
    }).finally(() => { opts.ops.setBusy(false); controller = null })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (!report) return
    removed([...report.done, ...goneIds(report)])
    const problems = reportProblems(t, report, nameOf, refsOf)
    const left = hasProblems(problems)
    const outcome = trashOutcome(targets, report, before)
    if (outcome.moved || outcome.emptied) undo.offer(trashMessage(outcome), outcome.undoIds, new Map(entries.map((e) => [e.id, e.name])), { hold: left })
    undo.say(copyFailedMessages(t, report, nameOf, 'trash'), undefined, new Map(entries.map((e) => [e.id, e.name])))
    const counted = countIsKnown(report.done.length, report.failed) ? { done: outcome.moved + outcome.emptied, total: targets.length } : null
    finish(left ? { ...problems, outcome: counted } : null, 'trash')
  }

  function trashMessage({ moved, emptied, folders }: TrashOutcome): string {
    const movedText = countMessage(t, folders ? 'media.trash.movedItems' : 'media.trash.moved', moved)
    const emptiedText = countMessage(t, 'media.trash.emptied', emptied)
    if (moved && emptied) return t('media.trash.summary', { moved: movedText, emptied: emptiedText })
    return moved ? movedText : emptiedText
  }

  async function deleteForGood(recursive: boolean) {
    const deps = opts.deps()
    const reported: { result?: DeleteItemsResult } = {}
    const { free: unused, refused: inUse } = splitByRefusal(listed, isRefused)
    const folderRows = state.value?.folderRows ?? []
    const usedFolders = folderRows.filter((f) => f.refs.length)
    const folderPaths = folderPathsOf(targets).filter((path) => !usedFolders.some((f) => f.path === path))
    if (!unused.length && !folderPaths.length) return
    const started = jobs.purge(unused)
    if (started !== null) {
      opts.ops.setBusy(true)
      if (!await started.finally(() => opts.ops.setBusy(false))) return
      opts.onStarted?.(unused.map(({ id }) => id))
      if (!folderPaths.length) {
        settle()
        return
      }
    }
    const files = started === null ? unused : []
    const signal = startRun(files.length + folderPaths.length)
    const r = await runAction(deleteItems, {
      deps, files, folderPaths, recursive, confirmed: true, ops: opts.ops, refresh: opts.refresh,
      signal, onProgress, report: (result) => { reported.result = result },
    }).finally(() => { controller = null })
    toastUnexpected(deps, r)
    const result = reported.result
    if (!result) return
    const removedFolders = result.folders.results.filter((item) => item.ok).map((item) => item.id)
    const gone = [...result.files.results.filter((item) => item.ok).map((item) => item.id), ...below.filter((f) => isBelow(f, removedFolders)).map((f) => f.id)]
    removed(gone)
    const problems = deleteProblems(t, result, nameOf)
    const referenced = t('media.trash.reason.referenced')
    const kept = [
      ...inUse.map((f) => ({ id: f.id, name: f.filename, reason: referenced, refs: uniquePages(refsOf(f.id)) })),
      ...usedFolders.map((f) => ({ id: f.path, name: f.path, reason: referenced, refs: f.refs })),
    ]
    const cancelled = result.files.cancelled === true || result.folders.cancelled === true
    const tried = new Set([...result.files.results, ...result.folders.results].map((item) => item.id))
    const notReached = cancelled
      ? [...files.map((f) => ({ id: f.id, name: f.filename })), ...folderPaths.map((path) => ({ id: path, name: path }))]
        .filter((item) => !tried.has(item.id)).map((item) => ({ ...item, reason: t('media.remove.notReached') }))
      : []
    const left = problems.failures.length > 0 || problems.skipped.length > 0 || cancelled
    const done = result.files.succeeded + result.folders.succeeded
    const failed = [...result.files.results, ...result.folders.results].filter((item) => !item.ok)
    const outcome = countIsKnown(done, failed) ? { done, total: files.length + inUse.length + folderPathsOf(targets).length } : null
    finish(left ? { failures: problems.failures, skipped: [...problems.skipped, ...kept, ...notReached], cancelled, outcome } : null, 'delete')
  }

  function removed(fileIds: string[]) {
    if (!fileIds.length) return
    opts.onRemoved?.(fileIds)
    void notifyMediaRemoved(fileIds)
  }

  function finish(problems: Problems | null, mode: RemovalDialogState['mode']) {
    if (problems) {
      state.value = { ...(state.value ?? removalState(mode, { ...counts(), entries, folderRows: foldersOf(false) })), ...problems, progress: null, stoppable: false, finished: true }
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

  async function confirm(recursive: boolean) {
    const current = state.value
    if (!current || current.finished || current.checking || opts.ops.busy()) return
    if (current.mode === 'trash') await moveToTrash()
    else if (current.mode === 'delete') await deleteForGood(recursive)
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

  return { state, startFailure: jobs.failure, open: computed(() => state.value !== null), askRemove, confirm, cancel, undoHeld, heldUndo: undo.held, undoNotice: undo.notice, dismissUndo: undo.dismiss }
}
