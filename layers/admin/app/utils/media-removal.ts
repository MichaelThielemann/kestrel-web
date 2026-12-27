import { pauseOf, pauseText, type PauseTrace, type ServerPause } from './server-pause'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { DeleteItemsResult } from '../actions/media'
import {
  MOVE_FAILED,
  PURGE_UNFINISHED,
  type BulkFailure,
  type BulkReport,
  PURGE_INCOMPLETE,
  PURGE_NOT_TRIED,
} from '../actions/mediaTrash'
import { FAILURE_TOAST_MS } from '../actions/steps/notify'
import type { Translate } from '../actions/types'
import { deleteReason, isNotEmpty } from './bulk-files'
import { unexpected } from './bulk-result'
import { countMessage } from './count-message'
import {
  errorIdOf,
  failureDisplay,
  isAnsweredRefusal,
  isOutcomeUnknown,
  isScopeTimeout,
  itemMessage,
  lacksAnswer,
  outcomeWords,
  type OutcomeWords,
  withDetail,
  isUnexpectedServerError,
  withOwnFix,
} from './api-failure'
import { consentRefused } from './delete-consent'
import {
  compactText,
  fixOf,
  messageOf,
  shownErrorId,
  technicalOf,
  type DisplayText,
  withFix,
  withMessage,
} from './display-text'
import { emptyFoldersBelow } from './library'
import type { OpItem } from './ops'
import { referrersOf } from './references'
import { seesServerDetail, unknownCause } from './reason-text'
import { mediaFailureReason } from './media-failure-reason'

/** What the removal dialog asks for: a final delete without a trash, a move to the trash of something in use or unverified, a final delete from the trash, or emptying it. */
export type RemovalMode = 'delete' | 'trash' | 'purge' | 'empty'

/** One file the removal dialog lists; `refused` marks one whose final delete the server says it would refuse, `uses` is the number of entries that use it and `hidden` how many of them the account may not read, `path` is null for an item without a public copy, which shows its type icon, and `inFolder` marks a file found below a selected folder. */
export interface RemovalEntry {
  id: string
  name: string
  path: string | null
  contentType?: string
  refs: ReferenceTo[]
  uses?: number
  hidden?: number
  refused?: boolean
  inFolder?: boolean
}

/** A folder the removal dialog lists: how many files it and the folders below it hold, whether there are any below it, and the pages that use any of the files, `uses` of them with `hidden` the account may not read; `blocked` marks one with a file the server says it would refuse to delete. `contents` has the ids of those files and the paths of those folders once they were read; without it `files` is only what the folder tree has, which the dialog does not show. */
export interface RemovalFolder {
  path: string
  files: number
  holdsFolders?: boolean
  contents?: readonly string[]
  refs: ReferenceTo[]
  uses?: number
  hidden?: number
  blocked?: boolean
}

/** Whether a final delete leaves the folder where it is because it is not empty: only `recursive` takes its contents along. */
export const staysFull = (folder: RemovalFolder, recursive: boolean): boolean =>
  !recursive && (folder.files > 0 || folder.holdsFolders === true)

/** Whether a folder in `now` holds a file or a folder that `before` did not count, or whether more entries use its files than before; one whose contents `before` had not read counts as such. */
export function holdsMore(before: readonly RemovalFolder[], now: readonly RemovalFolder[]): boolean {
  return now.some((folder) => {
    const was = before.find(({ path }) => path === folder.path)
    if (was?.contents === undefined || (folder.uses ?? 0) > (was.uses ?? 0)) return true
    const counted = new Set(was.contents)
    return folder.contents?.some((id) => !counted.has(id)) === true
  })
}

/** An item that was not removed, with the reason in words; `gone` marks one that no longer existed, which needs no action, `requestId` is the error id of a failed request, offered to copy, `inUse` marks a file kept because a page uses it, `asks` one that goes once the delete agrees to the entries that use it now, and `refs` are those pages when they are known and `total` how many entries the server counted. */
export interface RemovalProblem {
  id: string
  total?: number
  name: string
  reason: DisplayText
  gone?: boolean
  notRun?: boolean
  triable?: false
  requestId?: string
  refs?: ReferenceTo[]
  inUse?: boolean
  asks?: true
}

export interface RemovalDialogState {
  mode: RemovalMode
  files: number
  folders: number
  entries: RemovalEntry[]
  /** The contents of the chosen folders are read and the use of the files is looked up; a final delete cannot be confirmed yet. */
  checking: boolean
  /** A confirmed final delete reads the contents of the chosen folders once more before it sends anything. */
  rechecking: boolean
  /** How often the dialog asked again because the folders held more than it had counted. */
  changed: number
  /** The contents could not be read at first, only when the dialog asked again. */
  lateRead: boolean
  /** Whether the tick for the contents was set when the dialog last asked again. */
  ticked: boolean
  /** Why that second reading failed, so that nothing was deleted. */
  recheckFailure: DisplayText | null
  /** The answer of the check leaves open whether the server deletes some of the files. */
  undecided: boolean
  /** Whether these files are in use, where the site tracks references, or what the folders hold could not be checked. */
  unverified: boolean
  /** How many files the check did not get to, where it failed halfway. */
  unchecked: number
  /** How many of the chosen files the page the person sees does not show. */
  elsewhere: number
  /** A final delete runs in the browser although it takes a while. */
  inTab: boolean
  /** Why the check failed, worded by `failureText`; null when no request failed. */
  checkFailure: DisplayText | null
  /** The server is not ready to say what uses the files; nothing can be deleted until it is. */
  pause: ServerPause | null
  /** How many of the selected files a final delete sends, which leaves out those the server would refuse; null while that is not known. */
  deletable: number | null
  /** The selected folders. */
  folderRows: RemovalFolder[]
  /** How many of the selected folders hold no file the server would refuse to delete; null while that is not known. */
  deletableFolders: number | null
  /** How many of everything selected a final delete deleted; null when the run reports no count. */
  outcome: { done: number; total: number } | null
  /** How many entries a run that reports no `outcome` got through. */
  through?: number
  /** Blocks sent so far; shown only when there is more than one. */
  progress: { done: number; total: number } | null
  /** A stop can still take effect: the run has another request to send after the one under way. */
  stoppable: boolean
  failures: RemovalProblem[]
  /** The error id of one request that failed several items: the dialog names it once, and the rows do not repeat it. */
  sharedRequestId?: string
  skipped: RemovalProblem[]
  cancelled: boolean
  /** The run is over and the dialog only reports what was left. */
  finished: boolean
}

export function removalState(mode: RemovalMode, init: Partial<RemovalDialogState> = {}): RemovalDialogState {
  return {
    mode,
    files: 0,
    folders: 0,
    entries: [],
    checking: false,
    rechecking: false,
    changed: 0,
    lateRead: false,
    ticked: false,
    recheckFailure: null,
    undecided: false,
    unverified: false,
    unchecked: 0,
    elsewhere: 0,
    inTab: false,
    checkFailure: null,
    pause: null,
    deletable: null,
    folderRows: [],
    deletableFolders: null,
    outcome: null,
    progress: null,
    stoppable: false,
    failures: [],
    skipped: [],
    cancelled: false,
    finished: false,
    ...init,
  }
}

/** "3 files and 1 folder", "1 file", "2 folders". */
export function itemCountLabel(t: Translate, files: number, folders: number): string {
  const f = files === 1 ? t('media.remove.files') : t('media.remove.filesPlural', { n: files })
  const d = folders === 1 ? t('media.remove.folders') : t('media.remove.foldersPlural', { n: folders })
  if (files && folders) return t('media.remove.both', { files: f, folders: d })
  if (folders) return d
  return f
}

/** The pages that use something, each once however many of its fields do, with the union of their locales; a use in a field that is not localized holds in every locale and empties the list. */
export function uniquePages<T extends ReferenceTo>(refs: readonly T[]): T[] {
  const pages = new Map<string, T>()
  for (const ref of refs) {
    const key = `${ref.type}/${ref.id}`
    const seen = pages.get(key)
    if (seen === undefined) pages.set(key, ref)
    else if (seen.locales !== undefined || ref.locales !== undefined)
      pages.set(key, { ...seen, locales: mergeLocales(seen.locales, ref.locales) })
  }
  return [...pages.values()]
}

function mergeLocales(a: readonly string[] | undefined, b: readonly string[] | undefined): string[] {
  if (a === undefined || b === undefined) return [...(a ?? b ?? [])]
  if (a.length === 0 || b.length === 0) return []
  return [...new Set([...a, ...b])].sort()
}

/** How many entries the server counted for each row it would delete once the delete agrees to them, by id or path. */
export const toldUses = (rows: readonly RemovalProblem[]): ReadonlyMap<string, number> =>
  new Map(rows.flatMap(({ id, asks, total }) => (asks === true && total !== undefined ? [[id, total] as const] : [])))

/** `row` with at least the number of uses the server named for it, where the check found fewer or could not be made. */
export function withTold<T extends { uses?: number }>(row: T, told: number | undefined): T {
  return told === undefined || told <= (row.uses ?? 0) ? row : { ...row, uses: told }
}

/** Splits files into those the server would delete and those it says it would refuse. */
export function splitByRefusal<T extends { id: string }>(
  files: readonly T[],
  isRefused: (id: string) => boolean,
): { free: T[]; refused: T[] } {
  const free: T[] = []
  const refused: T[] = []
  for (const file of files) (isRefused(file.id) ? refused : free).push(file)
  return { free, refused }
}

const NOT_FOUND = 'not_found'

/** What to do about a file whose delete has begun; `fixInUse` for one a page still uses. */
export const DELETE_STARTED_FIXES = {
  fix: 'media.trash.deleteStarted.fix',
  fixInUse: 'media.trash.deleteStarted.fixInUse',
} as const

/** The words for each reason the server gives a skipped id. */
export const SKIP_REASON_KEYS: Readonly<Record<string, string>> = {
  referenced: 'media.trash.reason.referenced',
  [NOT_FOUND]: 'media.trash.reason.notFound',
  not_trashed: 'media.trash.reason.notTrashed',
  delete_started: 'media.trash.reason.deleteStarted',
}

function skippedProblems(
  t: Translate,
  report: BulkReport,
  nameOf: (id: string) => string,
  refsOf: (id: string) => readonly ReferenceTo[] = () => [],
): RemovalProblem[] {
  return report.skipped.map((s) => {
    const key = SKIP_REASON_KEYS[s.reason]
    const inUse = s.reason === 'referenced'
    const refs = inUse ? uniquePages(refsOf(s.id)) : []
    return {
      id: s.id,
      name: nameOf(s.id),
      reason:
        key === undefined
          ? unknownCause(t)
          : inUse && s.total !== undefined
            ? t(`error.referenced_${s.total === 1 ? 'one' : 'other'}`, { n: s.total })
            : t(key),
      ...(s.reason === NOT_FOUND ? { gone: true } : {}),
      ...(inUse ? { inUse, asks: true as const, ...(s.total === undefined ? {} : { total: s.total }) } : {}),
      ...(refs.length ? { refs } : {}),
    }
  })
}

/** The words for a delete that was not finished, by the code of its failure. */
export const PURGE_KEYS: Readonly<Record<string, { message: CatalogKey; fix: CatalogKey; adminFix?: CatalogKey }>> = {
  [PURGE_UNFINISHED]: {
    message: 'media.trash.deleteUnfinished',
    fix: 'media.trash.deleteUnfinished.fix',
    adminFix: 'media.trash.deleteUnfinished.adminFix',
  },
  [PURGE_NOT_TRIED]: { message: 'media.trash.notTried', fix: 'media.trash.notTried.fix' },
  [PURGE_INCOMPLETE]: {
    message: 'media.trash.deleteIncomplete',
    fix: 'media.trash.deleteUnfinished.fix',
    adminFix: 'media.trash.deleteUnfinished.adminFix',
  },
}

/** The text of a failed bulk request: `lead` and the message of the answer; an unexpected failure adds the error id, see `failureParts`. `outcome` words the write should no answer to it have come. */
export function bulkFailureText(
  t: Translate,
  failure: BulkFailure,
  lead: string,
  options: { id?: boolean; outcome?: OutcomeWords } = {},
): DisplayText {
  const shown = worded(t, failure)
  const said = shown === failure ? itemMessage(t, failure, lead) : withDetail(t, lead, shown.message)
  const text = failureDisplay(
    t,
    withStatement(t, said, failure, lead),
    { ...shown, outcome: options.outcome ?? outcomeWords(t, 'fileChange') },
    options.id === false ? { id: false } : {},
  )
  const purge = PURGE_KEYS[failure.code]
  return purge === undefined ? text : withFix(text, t((seesServerDetail() ? purge.adminFix : undefined) ?? purge.fix))
}

function worded(t: Translate, failure: BulkFailure): BulkFailure {
  const purge = PURGE_KEYS[failure.code]
  if (purge !== undefined) return { ...failure, message: t(purge.message) }
  return failure.code === MOVE_FAILED ? { ...failure, message: mediaFailureReason(t, undefined) } : failure
}

function withStatement(t: Translate, said: DisplayText, failure: BulkFailure, lead: string): DisplayText {
  if (failure.code === MOVE_FAILED) return withFix(said, t('media.trash.moveFailed.fix'))
  if (failure.status === 403 && isAnsweredRefusal(failure)) return withOwnFix(said, failure, t('list.forbidden.fix'))
  if (isUnexpectedServerError(failure)) return unexpectedWith(t, failure, lead)
  if (
    messageOf(said) !== withDetail(t, lead, '') ||
    failure.reached === false ||
    lacksAnswer(failure) ||
    isScopeTimeout(failure)
  )
    return said
  if (isAnsweredRefusal(failure)) {
    const bare = lead !== '' && fixOf(said) === undefined && technicalOf(said).length === 0
    return bare ? withMessage(said, () => withDetail(t, lead, t('error.refused'))) : said
  }
  if (failure.retryable === true)
    return { message: withDetail(t, lead, t('list.entryBusy')), fix: t('list.entryBusy.fix') }
  return unexpectedWith(t, failure, lead)
}

function unexpectedWith(t: Translate, failure: BulkFailure, lead: string): FailureParts {
  const parts = unexpected(t, failure)
  return { ...parts, message: withDetail(t, lead, parts.message) }
}

function notRunProblem(
  t: Translate,
  item: { id: string } & PauseTrace,
  nameOf: (id: string) => string,
): RemovalProblem[] {
  const pause = pauseOf(item)
  return pause === null
    ? []
    : [
        {
          id: item.id,
          name: nameOf(item.id),
          reason: pauseText(t, pause),
          notRun: true,
          ...(pause.retryable ? {} : { triable: false as const }),
        },
      ]
}

/** The failed and skipped items of a bulk report, named for the dialog, each failed one with its cause: that it failed is said once, above the rows. */
export function reportProblems(
  t: Translate,
  report: BulkReport,
  nameOf: (id: string) => string,
  refsOf?: (id: string) => readonly ReferenceTo[],
): Pick<RemovalDialogState, 'failures' | 'skipped' | 'cancelled' | 'sharedRequestId'> {
  const ids = report.failed.map((f) => errorIdOf(f)).filter((id): id is string => id !== undefined)
  const shared = ids.length > 1 && ids.every((id) => id === ids[0]) ? ids[0] : undefined
  const paused = new Set(report.failed.filter((f) => pauseOf(f) !== null).map((f) => f.id))
  return {
    ...(shared === undefined ? {} : { sharedRequestId: shared }),
    failures: report.failed
      .filter((f) => !paused.has(f.id))
      .map((f) => ({
        id: f.id,
        name: nameOf(f.id),
        reason: bulkFailureText(t, f, '', shared === undefined ? {} : { id: false }),
        ...(f.requestId && shared === undefined ? { requestId: f.requestId } : {}),
      })),
    skipped: [
      ...skippedProblems(t, report, nameOf, refsOf),
      ...report.failed.flatMap((f) => notRunProblem(t, f, nameOf)),
    ],
    cancelled: report.cancelled,
  }
}

/** Whether a run can say how far it got: not where nothing went through and a request had no answer, since the server may still be doing its work. */
export const countIsKnown = (done: number, failed: readonly { reached?: boolean }[]): boolean =>
  done > 0 || failed.every((entry) => entry.reached !== false)

/** The items a final delete did not remove: a refusal because more entries use the file than `agreed` says is skipped and names those entries, a folder that is not empty is skipped too, every other failure is a failure worded by `deleteReason`. */
export function deleteProblems(
  t: Translate,
  result: DeleteItemsResult,
  nameOf: (id: string) => string,
  { lang, agreed }: { lang: string; agreed?: ReadonlyMap<string, number> },
): Pick<RemovalDialogState, 'failures' | 'skipped'> {
  const failures: RemovalProblem[] = []
  const skipped: RemovalProblem[] = []
  for (const item of [...result.files.results, ...result.folders.results]) {
    if (item.ok) continue
    const paused = notRunProblem(t, item, nameOf)
    if (paused.length) {
      skipped.push(...paused)
      continue
    }
    const refs = item.code === 'CONFLICT' ? referrersOf(item.details) : []
    const changed = consentRefused(t, lang, item.details, { breakReferences: agreed?.get(item.id) ?? 0 })
    if (changed !== null) {
      skipped.push({
        id: item.id,
        name: nameOf(item.id),
        reason: changed,
        inUse: true,
        asks: true,
        ...(item.details?.total === undefined ? {} : { total: item.details.total }),
        ...(refs.length ? { refs: uniquePages(refs) } : {}),
      })
      continue
    }
    if (refs.length) {
      skipped.push({
        id: item.id,
        name: nameOf(item.id),
        reason: t('media.trash.reason.referenced'),
        refs: uniquePages(refs),
      })
      continue
    }
    if (isNotEmpty(item)) {
      skipped.push({ id: item.id, name: nameOf(item.id), reason: t('reason.media.not-empty') })
      continue
    }
    const reason = compactText(
      deleteReason(t, item, result.folders.results.includes(item) ? 'folder' : 'file', nameOf(item.id)),
    )
    failures.push({
      id: item.id,
      name: nameOf(item.id),
      reason,
      ...(item.requestId ? { requestId: item.requestId } : {}),
    })
  }
  return { failures, skipped }
}

/** The ids a removal skipped because they no longer existed. */
export function goneIds(report: BulkReport): string[] {
  return report.skipped.filter((s) => s.reason === NOT_FOUND).map((s) => s.id)
}

/** Whether a removal left something to report: a failure, a stop, or a skipped item that still exists. */
export function hasProblems(problems: Pick<RemovalDialogState, 'failures' | 'skipped' | 'cancelled'>): boolean {
  return problems.failures.length > 0 || problems.cancelled || problems.skipped.some((p) => !p.gone)
}

/** The ids a message offers to run again: the move or restore that left their public copy out of step. `again` marks a repeated run that did not finish them, `failure` the request of that run when it failed. */
export interface CopyRetry {
  kind: 'trash' | 'restore'
  ids: string[]
  again?: boolean
  failure?: BulkFailure
}

/** A message about the outcome of a run, with the tone of a toast; `timeout` overrides how long its toast stays, `retry` offers to finish the public copies. */
export interface RunMessage {
  type: 'success' | 'info' | 'warning' | 'error'
  message: DisplayText
  timeout?: number
  retry?: CopyRetry
}

const NAMES_LISTED = 3

function namesText(t: Translate, ids: readonly string[], nameOf: (id: string) => string): string {
  const shown = ids.slice(0, NAMES_LISTED).map(nameOf).join(', ')
  return ids.length > NAMES_LISTED ? t('media.trash.namesMore', { names: shown, n: ids.length - NAMES_LISTED }) : shown
}

/** The sentence for the items of `retry`: done, while their public copy is not, or with `after` only the latter, to follow a sentence that says they are done; an item without a known name is called a file, never by its id. */
export function copyMessage(
  t: Translate,
  retry: CopyRetry,
  nameOf: (id: string) => string,
  options: { after?: boolean } = {},
): DisplayText {
  const named = (id: string) => (nameOf(id) === id ? t('media.trash.unnamedFile') : nameOf(id))
  const [alone, following] =
    retry.kind === 'trash'
      ? ['media.trash.copyFailedTrash', 'media.trash.copyStillOnline']
      : ['media.trash.copyFailedRestore', 'media.trash.copyStillUnwritten']
  const text = t(options.after && !retry.again ? following : alone, { names: namesText(t, retry.ids, named) })
  if (!retry.again) return withFix(text, t('media.trash.copyRetry.fix'))
  const again = `${t('media.trash.copyRetryAgain')} ${text}`
  if (!retry.failure) return withFix(again, unexpected(t, {}).fix)
  const outcome = outcomeWords(t, retry.kind === 'trash' ? 'copyRemove' : 'copyWrite', {
    names: namesText(t, retry.ids, named),
  })
  const said = bulkFailureText(t, retry.failure, isOutcomeUnknown(retry.failure) ? text : again, { outcome })
  return withOwnFix(said, retry.failure, t(seesServerDetail() ? 'error.serverLog.fix' : 'reason.details.editor'))
}

const copyWarning = (t: Translate, retry: CopyRetry, nameOf: (id: string) => string): RunMessage => ({
  type: 'warning',
  message: copyMessage(t, retry, nameOf),
  retry,
})

/** The items of a trash or restore run that are in their target state while their public copy is not: said as done, with an offer to repeat the run, which finishes the copy. */
export function copyFailedMessages(
  t: Translate,
  report: BulkReport,
  nameOf: (id: string) => string,
  kind: CopyRetry['kind'],
): RunMessage[] {
  const ids = [...new Set(report.copyFailed.map((f) => f.id))]
  return ids.length ? [copyWarning(t, { kind, ids }, nameOf)] : []
}

/** What repeating a run for items with an unfinished public copy did: the copies are in order, or the ones still left, offered once more. The items of a failed request are in their target state already, so their copy counts as left too. */
export function copyRetryMessages(
  t: Translate,
  report: BulkReport,
  nameOf: (id: string) => string,
  kind: CopyRetry['kind'],
): RunMessage[] {
  const ids = [...new Set([...report.failed, ...report.copyFailed].map((f) => f.id))]
  if (!ids.length) return [{ type: 'success', message: t('media.trash.copyDone') }]
  const failure = report.failed[0]
  return [copyWarning(t, { kind, ids, again: true, ...(failure ? { failure } : {}) }, nameOf)]
}

function restoreSkips(
  t: Translate,
  skipped: BulkReport['skipped'],
  nameOf: (id: string) => string,
  leftOut: number,
): RunMessage[] {
  const byReason = new Map<string, string[]>()
  for (const s of skipped) byReason.set(s.reason, [...(byReason.get(s.reason) ?? []), s.id])
  const begun = leftOut + (byReason.get('delete_started')?.length ?? 0)
  byReason.delete('delete_started')
  const messages = [...byReason].map(([code, ids]): RunMessage => {
    const key = SKIP_REASON_KEYS[code]
    const [only, ...rest] = ids
    const one = only !== undefined && rest.length === 0 ? only : undefined
    if (key === undefined) {
      const cause = unknownCause(t)
      const lead = t('media.trash.notRestored', { names: one === undefined ? namesText(t, ids, nameOf) : nameOf(one) })
      return { type: 'warning', message: { ...cause, message: withDetail(t, lead, cause.message) }, timeout: 0 }
    }
    const reason = t(key).replace(/\.$/, '')
    const message =
      one === undefined
        ? t('media.trash.notRestoredMany', { n: ids.length, reason, names: namesText(t, ids, nameOf) })
        : t('media.trash.notRestored', { names: `${nameOf(one)} (${reason})` })
    return { type: 'warning', message, timeout: 0 }
  })
  if (begun > 0) messages.push({ type: 'warning', message: countMessage(t, 'media.trash.leftOut', begun) })
  return messages
}

function restoreFailures(t: Translate, failed: readonly BulkFailure[], nameOf: (id: string) => string): RunMessage[] {
  const byRequest = new Map<string, BulkFailure[]>()
  for (const f of failed) {
    const key = errorIdOf(f) ?? `${f.status} ${f.message}`
    byRequest.set(key, [...(byRequest.get(key) ?? []), f])
  }
  return [...byRequest.values()].flatMap((group) => {
    const first = group[0]
    if (!first) return []
    const names = group.map((f) => nameOf(f.id)).join(', ')
    const outcome = outcomeWords(t, group.length === 1 ? 'filesRestore_one' : 'filesRestore_other', { names })
    const message = bulkFailureText(t, first, t('media.trash.restoreFailed', { names }), { outcome })
    return [
      {
        type: 'error' as const,
        message,
        ...(shownErrorId(message, errorIdOf(first)) ? { timeout: FAILURE_TOAST_MS } : {}),
      },
    ]
  })
}

/** What a restore did, in words: how many came back, which were skipped and why, with the `leftOut` files not sent because their delete has begun, which failed, with the message of the answer and, unless the server answered with a 400, 409 or 422, the error id of their request, and which came back under a new name. Says nothing about success when nothing came back. A failure whose message names an error id stays until it is dismissed. */
export function restoreMessages(
  t: Translate,
  report: BulkReport,
  nameOf: (id: string) => string,
  leftOut = 0,
): RunMessage[] {
  const messages: RunMessage[] = []
  if (report.done.length)
    messages.push({ type: 'success', message: countMessage(t, 'media.trash.restored', report.done.length) })
  messages.push(...restoreSkips(t, report.skipped, nameOf, leftOut))
  messages.push(...restoreFailures(t, report.failed, nameOf))
  if (report.renamed.length)
    messages.push({
      type: 'info',
      message: t('media.trash.renamed', { names: report.renamed.map((rn) => `${rn.from} → ${rn.to}`).join(', ') }),
    })
  messages.push(...copyFailedMessages(t, report, nameOf, 'restore'))
  return messages
}

/** What a trash run did to its targets: `moved` targets are in the trash, `folders` of them folders with `inFolders` files, `emptied` folders held nothing to trash and are gone, and `undoIds` are the ids the run moved, which an undo brings back. */
export interface TrashOutcome {
  moved: number
  emptied: number
  undoIds: string[]
  folders?: number
  inFolders?: number
}

/** Reads a trash report against its targets; `counts` are the folder counts from before the run. */
export function trashOutcome(
  targets: readonly OpItem[],
  report: BulkReport,
  counts: Map<string, number>,
): TrashOutcome {
  const done = new Set(report.done)
  const unchanged = new Set(report.unchanged)
  const folders = new Map(report.folders.map((f) => [f.path, f.moved]))
  let moved = 0
  let emptied = 0
  let movedFolders = 0
  let inFolders = 0
  for (const target of targets) {
    if (target.type === 'file') {
      if (done.has(target.id)) moved++
      continue
    }
    const ids = folders.get(target.path)
    if (ids === undefined) continue
    if (ids.length) {
      moved++
      movedFolders++
      inFolders += ids.length
    } else emptied++
    emptied += emptyFoldersBelow(target.path, counts).length
  }
  return {
    moved,
    emptied,
    undoIds: report.done.filter((id) => !unchanged.has(id)),
    ...(movedFolders ? { folders: movedFolders, inFolders } : {}),
  }
}
