import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import { formatCount } from './count-format'
import { bySort, countMessage } from './count-message'
import { withDetail } from './api-failure'
import { withFix, withMessage, type DisplayText } from './display-text'
import type { IconName } from './icons'
import type { ResultRow } from './bulk-result'
import { failedRowStatus, type ProgressRowStatus, type ProgressRowTone } from './progress-row'
import { filesElsewhere } from './media-facts'
import {
  itemCountLabel,
  staysFull,
  uniquePages,
  type RemovalDialogState,
  type RemovalEntry,
  type RemovalFolder,
  type RemovalProblem,
} from './media-removal'
import { pluralRule } from './validation-text'

/** Files listed in the dialog before the rest collapses into a count. */
export const PREVIEW_ROWS = 4

const HINT_KEYS = {
  delete: 'media.deleteHint',
  trash: 'media.remove.trashHint',
  purge: 'media.remove.purgeHint',
  empty: 'media.remove.emptyHint',
} as const

/** One line of the removal dialog: a file or folder, what became of it and the pages that use it. */
export interface RemovalRow {
  id: string
  name: string
  /** The file shown as thumbnail; null for a folder and for a file this run did not select, such as one inside a selected folder. */
  entry: RemovalEntry | null
  folder: boolean
  /** The icon of a row that stands for neither a file nor a folder. */
  icon?: IconName
  tone: ProgressRowTone
  status?: ProgressRowStatus
  meta?: string
  message?: DisplayText
  refs: ReferenceTo[]
  /** How many entries use it, and how many of them the account may not read. */
  uses?: number
  hidden?: number
  requestId?: string
}

/** A notice of the dialog; `spoken` marks one that the status region of the dialog reads out in its place. */
export interface RemovalAlert {
  variant: 'info' | 'warning' | 'error'
  text: DisplayText
  errorId?: string
  spoken?: boolean
}

/** What becomes of the content of the chosen folders: the text of the tick box a final delete takes it along with and what happens without the tick, or for the trash, which always takes it along, that it does. */
export interface FolderContents {
  offer?: string
  note: string
}

export interface RemovalView {
  title: string
  /** The one file the title names. */
  file?: string
  confirmLabel: string
  /** The files of a finished final delete the server ran none of what is left of, as a result on entries names them. */
  notRun?: ResultRow[]
  /** What a finished final delete left that another one can take: the files the server did not run, or those that more entries use than it agreed to. */
  retry?: { ids: string[]; label: string; danger?: true }
  /** A final delete would only be refused: every selected file is in use. */
  blocked: boolean
  /** Without their contents, a final delete has nothing left to send: the folders are not empty. */
  nothingLeft: boolean
  rows: RemovalRow[]
  /** Entries past the preview. */
  more: number
  alerts: RemovalAlert[]
  hint: string | null
  contents: FolderContents | null
}

const plural = (t: Translate, key: string, n: number) => (n === 1 ? t(key) : t(`${key}Plural`, { n }))

function namedItem(state: RemovalDialogState): { name: string; file: boolean } | undefined {
  if (state.mode === 'empty' || state.files + state.folders !== 1) return undefined
  const name = state.folders === 0 ? state.entries.find((entry) => !entry.inFolder)?.name : state.folderRows[0]?.path
  return name === undefined ? undefined : { name, file: state.folders === 0 }
}

const isUsed = (row: Pick<RemovalEntry, 'refs' | 'uses'>): boolean => (row.uses ?? row.refs.length) > 0
const hiddenOf = (row: { uses?: number; hidden?: number }) => ({
  ...(row.uses ? { uses: row.uses } : {}),
  ...(row.hidden ? { hidden: row.hidden } : {}),
})

const usedFiles = (state: RemovalDialogState) =>
  state.entries.filter((e) => !e.inFolder && isUsed(e) && (state.mode === 'trash' || !e.refused)).length
const usedFolders = (state: RemovalDialogState) =>
  state.folderRows.filter((f) => isUsed(f) && (state.mode === 'trash' || !f.blocked)).length
const sendsUsed = (state: RemovalDialogState) => usedFiles(state) + usedFolders(state) > 0

interface Asked {
  mixed: boolean
  staying: number
}

function asked(t: Translate, state: RemovalDialogState, { mixed, staying }: Asked, part: 'title' | 'confirm'): string {
  if (state.mode === 'empty') return t(`media.remove.${part}.empty`)
  const chosen = itemCountLabel(t, state.files, state.folders - staying)
  if (state.mode === 'trash') return t(`media.remove.${part}.delete`, { what: chosen })
  if (state.deletable === null) return t(`media.remove.${part}.purge`, { what: chosen })
  const taken = itemCountLabel(t, state.deletable, (state.deletableFolders ?? 0) - staying)
  if (state.undecided || state.unchecked > 0) return t(`media.remove.${part}.deleteUpTo`, { what: taken })
  if (mixed && state.folders === 0 && !sendsUsed(state)) {
    return part === 'title'
      ? plural(t, 'media.remove.title.deleteUnused', state.deletable)
      : t('media.remove.confirm.deleteUnusedPlural', { n: state.deletable })
  }
  return t(`media.remove.${part}.purge`, { what: mixed ? taken : chosen })
}

function title(t: Translate, state: RemovalDialogState, going: Asked): string {
  const item = namedItem(state)
  if (!state.finished)
    return item
      ? t(state.mode === 'trash' ? 'media.remove.title.named' : 'media.remove.title.purgeNamed', { name: item.name })
      : asked(t, state, going, 'title')
  const { outcome } = state
  const nothing = () =>
    item ? t('media.remove.title.notDeletedNamed', { name: item.name }) : t('media.remove.title.none')
  if (state.mode === 'trash') return outcome?.done === 0 ? nothing() : t('media.remove.title.partlyMoved')
  if (!outcome) return state.through === 0 ? nothing() : t('media.remove.title.partlyMoved')
  if (outcome.done === 0) return nothing()
  return t('media.remove.title.some', outcome)
}

function confirmLabel(t: Translate, state: RemovalDialogState, going: Asked): string {
  if (state.mode !== 'empty') {
    const taken =
      state.mode === 'trash' || state.deletable === null
        ? state.files + state.folders - going.staying
        : state.deletable + (state.deletableFolders ?? 0) - going.staying
    if (taken === 1) return state.mode === 'trash' ? t('media.remove.confirm.trash') : t('trash.purge')
  }
  return asked(t, state, going, 'confirm')
}

const inUseStatus = (t: Translate): ProgressRowStatus => ({
  text: t('media.remove.inUseStatus'),
  icon: 'link',
  tone: 'warning',
})

const filesText = (t: Translate, state: RemovalDialogState, read: boolean, files: number): string =>
  state.checking ? t('media.remove.counting') : read ? itemCountLabel(t, files, 0) : t('media.remove.uncounted')

function previewRows(t: Translate, state: RemovalDialogState): RemovalRow[] {
  const folders = state.folderRows.map((folder): RemovalRow => ({
    id: folder.path,
    name: folder.path,
    entry: null,
    folder: true,
    tone: 'default',
    refs: uniquePages(folder.refs),
    meta: filesText(t, state, folder.contents !== undefined, folder.files),
    ...hiddenOf(folder),
    ...(isUsed(folder) ? { status: inUseStatus(t) } : {}),
  }))
  const own = state.entries.filter((e) => !e.inFolder)
  const files = [...own.filter(isUsed), ...own.filter((e) => !isUsed(e))].map((entry): RemovalRow => ({
    id: entry.id,
    name: entry.name,
    entry,
    folder: false,
    tone: 'default',
    refs: uniquePages(entry.refs),
    ...hiddenOf(entry),
    ...(isUsed(entry) ? { status: inUseStatus(t) } : {}),
  }))
  const rows = [...folders, ...files]
  return [...rows.filter((row) => row.status), ...rows.filter((row) => !row.status)].slice(0, PREVIEW_ROWS)
}

const previewCount = (state: RemovalDialogState) =>
  state.folderRows.length + state.entries.filter((e) => !e.inFolder).length

function problemRow(t: Translate, state: RemovalDialogState, problem: RemovalProblem, failed: boolean): RemovalRow {
  const entry = state.entries.find((e) => e.id === problem.id) ?? null
  const base = {
    id: problem.id,
    name: problem.name,
    entry,
    folder: entry === null && state.folderRows.some((f) => f.path === problem.id),
    refs: problem.refs ?? [],
    ...(failed && state.mode === 'empty' ? { icon: 'trash' as const } : {}),
  }
  if (failed) {
    const status = failedRowStatus(state.outcome?.done ?? state.through ?? 0, {
      text: t('media.remove.failed'),
      icon: 'circle-x',
      tone: 'danger',
    })
    return {
      ...base,
      tone: 'danger',
      message: problem.reason,
      ...(status ? { status } : {}),
      ...(problem.requestId ? { requestId: problem.requestId } : {}),
    }
  }
  if (base.refs.length || problem.inUse)
    return {
      ...base,
      tone: 'warning',
      status: inUseStatus(t),
      ...(base.refs.length && !problem.asks ? {} : { message: problem.reason }),
    }
  if (problem.notRun)
    return {
      ...base,
      tone: 'default',
      status: { text: t('bulkJob.heading.left'), icon: 'info', tone: 'muted' } satisfies ProgressRowStatus,
    }
  return {
    ...base,
    tone: 'default',
    message: problem.reason,
    ...(problem.gone
      ? {}
      : { status: { text: t('media.remove.kept'), icon: 'info', tone: 'muted' } satisfies ProgressRowStatus }),
  }
}

function someInUse(t: Translate, key: string, used: number, total: number): string {
  return used === 1 ? t(`${key}One`, { total }) : t(key, { used, total })
}

function partlyInUse(t: Translate, state: RemovalDialogState): string {
  const files = state.files - (state.deletable ?? 0)
  const folders = state.folders - (state.deletableFolders ?? 0)
  return bySort(files, folders, {
    files: () =>
      someInUse(
        t,
        state.mode === 'purge' ? 'media.remove.someInUseTrash' : 'media.remove.someInUse',
        files,
        state.files,
      ),
    folders: () => someInUse(t, 'media.remove.someFoldersInUse', folders, state.folders),
    items: () => someInUse(t, 'media.remove.someInUseItems', files + folders, state.files + state.folders),
  })()
}

function contentsOf(t: Translate, state: RemovalDialogState): FolderContents | null {
  const unread = (folder: RemovalFolder) => folder.contents === undefined && !state.checking
  const held = state.folderRows.filter((folder) =>
    state.mode === 'delete'
      ? !folder.blocked && (unread(folder) || staysFull(folder, false))
      : unread(folder) || folder.files > 0,
  )
  if (!held.length) return null
  const files = held.reduce((sum, folder) => sum + folder.files, 0)
  const read = held.every((folder) => folder.contents !== undefined)
  const amount = filesText(t, state, read, files).replaceAll(' ', '\u00a0')
  const worded = (key: string) => t(held.length === 1 ? key : `${key}Plural`, { n: held.length, files: amount })
  if (state.mode === 'trash') return { note: worded('media.remove.contentsTrashed') }
  const several = state.folderRows.length > 1
  const note = t(several ? 'media.remove.contentsStayPlural' : 'media.remove.contentsStay')
  if (files === 0 && read && !state.checking) return { offer: t('media.remove.contentsFolders'), note }
  const what =
    several && held[0] && held.length === 1
      ? t('media.remove.contentsDeleteNamed', { name: held[0].path })
      : worded('media.remove.contentsDelete')
  return { offer: read || state.checking ? t('media.remove.contentsCounted', { what, files: amount }) : what, note }
}

function hintOf(t: Translate, state: RemovalDialogState, until: string | null): string {
  if (state.mode === 'trash' && until !== null) return `${hintOf(t, state, null)} ${until}`
  if (state.mode === 'trash' && !(state.files === 1 && state.folders === 0)) return t('media.remove.trashHintPlural')
  if (state.mode === 'purge' && !state.unverified && (state.checking || state.deletable !== null))
    return t('media.deleteHint')
  return t(HINT_KEYS[state.mode])
}

function counted(
  t: Translate,
  state: RemovalDialogState,
  problems: readonly RemovalProblem[],
  keys: { files: string; folders: string; items: string },
): string {
  const folders = problems.filter((problem) => state.folderRows.some((row) => row.path === problem.id)).length
  return plural(t, bySort(problems.length - folders, folders, keys), problems.length)
}

const failedText = (t: Translate, state: RemovalDialogState): string =>
  counted(t, state, state.failures, {
    files: state.mode === 'trash' ? 'media.remove.someNotMoved' : 'media.remove.someFailed',
    folders: 'media.remove.someFoldersFailed',
    items: 'media.remove.someItemsNotMoved',
  })

function asksAgain(t: Translate, state: RemovalDialogState, blocked: boolean): DisplayText {
  const why = withDetail(
    t,
    t('media.remove.title.none'),
    plural(t, state.lateRead ? 'media.remove.readLate' : 'media.remove.changed', state.folders),
  )
  return blocked
    ? why
    : withFix(
        why,
        t(
          state.ticked && contentsOf(t, state)?.offer !== undefined
            ? 'media.remove.changed.fixTicked'
            : 'media.remove.changed.fix',
        ),
      )
}

function allInUse(t: Translate, state: RemovalDialogState): DisplayText {
  return withFix(
    state.folders === 0 ? plural(t, 'media.remove.allInUse', state.files) : t('media.remove.allInUseItems'),
    t(state.folders === 0 && state.files === 1 ? 'media.remove.inUse.fix' : 'media.remove.inUse.fixPlural'),
  )
}

function usedLead(t: Translate, state: RemovalDialogState, lang: string): string {
  const [files, folders] = [usedFiles(state), usedFolders(state)]
  const [total, n] = [state.files + state.folders, files + folders]
  if (total === 1) return t(folders === 1 ? 'media.remove.folderInUse' : 'media.remove.allInUse')
  if (state.folders > 0)
    return n === total
      ? t('media.remove.allInUseItems')
      : t(`media.remove.itemsInUse_${pluralRule(lang, n)}`, {
          n: formatCount(n, lang),
          total: formatCount(total, lang),
        })
  return n === total
    ? t('media.facts.usedAll', { total: formatCount(total, lang) })
    : t(`media.facts.used_${pluralRule(lang, n)}`, { n: formatCount(n, lang), total: formatCount(total, lang) })
}

function usedEffect(t: Translate, state: RemovalDialogState, lang: string): string {
  const lead = usedLead(t, state, lang)
  if (state.mode === 'purge')
    return `${lead} ${t(state.files === 1 ? 'media.remove.usedPurge' : 'media.remove.usedPurgePlural')}`
  const gone = t(state.files === 1 && state.folders === 0 ? 'media.remove.leavesSite' : 'media.remove.leavesSitePlural')
  return [
    lead,
    gone,
    t('list.deleteUsedEffect'),
    ...(state.mode === 'trash' ? [t('list.deleteUsedRestore')] : []),
  ].join(' ')
}

function alertsOf(
  t: Translate,
  state: RemovalDialogState,
  blocked: boolean,
  partlyUsed: boolean,
  lang: string,
): RemovalAlert[] {
  const alerts: RemovalAlert[] = []
  if (state.finished) {
    const [skipped] = waiting(state).length ? [] : state.skipped.filter((p) => p.notRun)
    if (skipped)
      alerts.push({
        variant: 'warning',
        text: withMessage(skipped.reason, (message) => withDetail(t, t('media.remove.notRun'), message)),
      })
    const kept = state.mode === 'trash' ? [] : state.skipped.filter((p) => p.inUse || p.refs?.length)
    if (kept.length)
      alerts.push({
        variant: 'warning',
        text: counted(t, state, kept, {
          files: 'media.remove.keptInUse',
          folders: 'media.remove.keptFolders',
          items: 'media.remove.keptItems',
        }),
      })
    if (state.failures.length)
      alerts.push({
        variant: 'error',
        text: state.mode === 'empty' ? t('media.remove.emptyFailed') : failedText(t, state),
        ...(state.sharedRequestId ? { errorId: state.sharedRequestId } : {}),
      })
    if (state.cancelled)
      alerts.push({
        variant: 'info',
        text: t(state.mode === 'trash' ? 'media.remove.cancelledTrash' : 'media.remove.cancelled'),
      })
    return alerts
  }
  if (state.recheckFailure) alerts.push({ variant: 'error', text: state.recheckFailure })
  else if (state.rechecking)
    alerts.push({ variant: 'info', text: plural(t, 'media.remove.reading', state.folders), spoken: true })
  else if (state.changed) alerts.push({ variant: 'warning', text: asksAgain(t, state, blocked) })
  if (blocked) alerts.push({ variant: 'warning', text: allInUse(t, state) })
  else if (partlyUsed) alerts.push({ variant: 'warning', text: partlyInUse(t, state) })
  if (state.checking)
    alerts.push({
      variant: 'info',
      text: state.folders ? plural(t, 'media.remove.reading', state.folders) : t('media.remove.checking'),
    })
  if (state.mode === 'trash' && sendsUsed(state)) alerts.push({ variant: 'warning', text: usedEffect(t, state, lang) })
  if ((state.mode === 'delete' || state.mode === 'purge') && !state.checking) {
    if (state.undecided && state.deletable !== null)
      alerts.push({ variant: 'warning', text: t('media.remove.undecided') })
    if (sendsUsed(state)) alerts.push({ variant: 'warning', text: usedEffect(t, state, lang) })
  }
  if (state.unverified && !state.pause && !state.recheckFailure && !state.rechecking)
    alerts.push({
      variant: 'warning',
      text: state.checkFailure ?? countMessage(t, 'media.remove.unverified', state.folders ? 2 : state.files),
    })
  return alerts
}

/** What else is known about the chosen files before they are removed, one line each. */
export function removalFacts(t: Translate, lang: string, state: RemovalDialogState): string[] {
  if (state.finished) return []
  return [...filesElsewhere(t, lang, state.elsewhere, state.files), ...(state.inTab ? [t('list.runsInTab')] : [])]
}

function waiting(state: RemovalDialogState): RemovalDialogState['skipped'] {
  const only =
    state.finished &&
    (state.mode === 'delete' || state.mode === 'purge') &&
    state.failures.length === 0 &&
    !state.cancelled
  return only && state.skipped.every((row) => row.notRun) ? state.skipped : []
}

function retryOf(t: Translate, state: RemovalDialogState): RemovalView['retry'] {
  const asks = state.finished && state.mode !== 'trash' ? state.skipped.filter((row) => row.asks) : []
  if (asks.length > 0) {
    const folders = asks.filter((row) => state.folderRows.some(({ path }) => path === row.id)).length
    return {
      ids: asks.map((row) => row.id),
      label: t('media.remove.askUsed', { what: itemCountLabel(t, asks.length - folders, folders) }),
      danger: true,
    }
  }
  const rows = waiting(state)
  if (rows.length === 0 || rows.some((row) => row.triable === false)) return undefined
  const label =
    rows.length === 1 || state.folders > 0 ? t('common.retry') : t('media.remove.retryFiles', { n: rows.length })
  return { ids: rows.map((row) => row.id), label }
}

/** What the removal dialog shows for its state: title, buttons, rows and notices, so that the component only lays them out. A final delete, from the trash too, that finds pages using some of the files names what happens there; files the server would refuse are left out, and with nothing else left the dialog offers only closing. `until` says when the trash lets go of them. Without `recursive`, the tick for the contents, it counts no folder that is not empty. */
export function removalView(
  t: Translate,
  state: RemovalDialogState,
  recursive = false,
  until: string | null = null,
  lang = 'en',
): RemovalView {
  const final = (state.mode === 'delete' || state.mode === 'purge') && !state.finished
  const known =
    final && (!state.unverified || state.unchecked > 0) && state.deletable !== null && state.deletableFolders !== null
  const items = state.files + state.folders
  const deletable = (state.deletable ?? 0) + (state.deletableFolders ?? 0)
  const partlyUsed = known && deletable < items
  const blocked = known && items > 0 && deletable === 0
  const full =
    state.mode === 'delete'
      ? state.folderRows.filter((folder) => !folder.blocked && staysFull(folder, recursive)).length
      : 0
  const onlyFull =
    final &&
    !blocked &&
    full > 0 &&
    (state.deletable ?? state.files) + (state.deletableFolders ?? state.folders) === full
  const going = { mixed: partlyUsed && !blocked, staying: onlyFull ? 0 : full }
  const rows = state.finished
    ? [
        ...state.failures.map((p) => problemRow(t, state, p, true)),
        ...state.skipped.map((p) => problemRow(t, state, p, false)),
      ]
    : previewRows(t, state)
  const showHint = !state.finished && !blocked
  const item = namedItem(state)
  const retry = retryOf(t, state)
  const left = waiting(state)
  const notRun = left.map((row): ResultRow => ({
    id: row.id,
    name: row.name,
    reason: row.reason,
    triable: row.triable !== false,
    notRun: true,
    ...(state.folderRows.some((folder) => folder.path === row.id) ? { icon: 'folder' as const } : {}),
  }))
  return {
    ...(retry === undefined ? {} : { retry }),
    ...(notRun.length === 0 ? {} : { notRun }),
    title:
      left.length > 0
        ? t('list.notRunTitle', { action: t('common.delete'), n: left.length })
        : blocked
          ? item
            ? t('media.remove.title.blockedNamed', { name: item.name })
            : t('media.remove.title.blocked')
          : title(t, state, going),
    ...(item?.file ? { file: item.name } : {}),
    confirmLabel: confirmLabel(t, state, going),
    blocked,
    nothingLeft: onlyFull && !state.checking,
    rows,
    more: state.finished ? 0 : Math.max(0, previewCount(state) - PREVIEW_ROWS),
    alerts: alertsOf(t, state, blocked, partlyUsed, lang),
    hint: showHint ? hintOf(t, state, until) : null,
    contents: showHint ? contentsOf(t, state) : null,
  }
}
