import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Translate } from '../actions/types'
import type { ProgressRowStatus, ProgressRowTone } from './progress-row'
import { itemCountLabel, uniquePages, type RemovalDialogState, type RemovalEntry, type RemovalProblem } from './media-removal'

/** Files listed in the dialog before the rest collapses into a count. */
export const PREVIEW_ROWS = 4

const HINT_KEYS = { delete: 'media.deleteHint', trash: 'media.remove.trashHint', purge: 'media.remove.purgeHint', empty: 'media.remove.emptyHint' } as const

/** One line of the removal dialog: a file or folder, what became of it and the pages that use it. */
export interface RemovalRow {
  id: string
  name: string
  /** The file shown as thumbnail; null for a folder. */
  entry: RemovalEntry | null
  tone: ProgressRowTone
  status?: ProgressRowStatus
  message?: string
  refs: ReferenceTo[]
  requestId?: string
}

export interface RemovalAlert { variant: 'info' | 'warning' | 'error'; text: string }

export interface RemovalView {
  title: string
  confirmLabel: string
  /** A final delete would only be refused: every selected file is in use. */
  blocked: boolean
  rows: RemovalRow[]
  /** Entries past the preview. */
  more: number
  alerts: RemovalAlert[]
  hint: string | null
}

const plural = (t: Translate, key: string, n: number) => (n === 1 ? t(key) : t(`${key}Plural`, { n }))

function title(t: Translate, state: RemovalDialogState): string {
  if (!state.finished) return t(`media.remove.title.${state.mode}`, { what: itemCountLabel(t, state.files, state.folders) })
  const { outcome } = state
  if (!outcome) return t('media.remove.title.partial')
  if (outcome.done === 0) return t(state.folders === 0 ? 'media.remove.title.noFile' : 'media.remove.title.none')
  return t('media.remove.title.some', outcome)
}

function confirmLabel(t: Translate, state: RemovalDialogState, mixed: boolean): string {
  if (!mixed || state.deletable === null) return t(`media.remove.confirm.${state.mode}`, { what: itemCountLabel(t, state.files, state.folders) })
  if (state.folders === 0) return plural(t, 'media.remove.confirm.deleteUnused', state.deletable)
  return t('media.remove.confirm.delete', { what: itemCountLabel(t, state.deletable, state.folders) })
}

const inUseStatus = (t: Translate): ProgressRowStatus => ({ text: t('media.remove.inUseStatus'), icon: 'link', tone: 'warning' })

function previewRows(t: Translate, state: RemovalDialogState): RemovalRow[] {
  const used = state.entries.filter((e) => e.refs.length)
  const rest = state.entries.filter((e) => !e.refs.length)
  return [...used, ...rest].slice(0, PREVIEW_ROWS).map((entry) => ({
    id: entry.id, name: entry.name, entry, tone: 'default', refs: uniquePages(entry.refs),
    ...(entry.refs.length ? { status: inUseStatus(t) } : {}),
  }))
}

function problemRow(t: Translate, state: RemovalDialogState, problem: RemovalProblem, failed: boolean): RemovalRow {
  const entry = state.entries.find((e) => e.id === problem.id) ?? null
  const base = { id: problem.id, name: problem.name, entry, refs: problem.refs ?? [] }
  if (failed) return { ...base, tone: 'danger', message: problem.reason, status: { text: t('media.remove.failed'), icon: 'circle-x', tone: 'danger' }, ...(problem.requestId ? { requestId: problem.requestId } : {}) }
  if (base.refs.length) return { ...base, tone: 'warning', status: inUseStatus(t) }
  return { ...base, tone: 'default', message: problem.reason, ...(problem.gone ? {} : { status: { text: t('media.remove.kept'), icon: 'info', tone: 'muted' } satisfies ProgressRowStatus }) }
}

function alertsOf(t: Translate, state: RemovalDialogState, blocked: boolean, mixed: boolean): RemovalAlert[] {
  const alerts: RemovalAlert[] = []
  if (state.finished) {
    const kept = state.skipped.filter((p) => p.refs?.length).length
    if (kept) alerts.push({ variant: 'warning', text: plural(t, 'media.remove.keptInUse', kept) })
    if (state.failures.length) alerts.push({ variant: 'error', text: t('media.remove.someFailed') })
    if (state.cancelled) alerts.push({ variant: 'info', text: t('media.remove.cancelled') })
    return alerts
  }
  if (blocked) alerts.push({ variant: 'warning', text: plural(t, 'media.remove.allInUse', state.files) })
  else if (mixed && state.deletable !== null) alerts.push({ variant: 'warning', text: t('media.remove.someInUse', { used: state.files - state.deletable, total: state.files }) })
  if (state.unverified) alerts.push({ variant: 'warning', text: state.checkFailure ?? t('media.remove.unverified') })
  return alerts
}

/** What the removal dialog shows for its state: title, buttons, rows and notices, so that the component only lays them out. A final delete that finds pages using some of the files offers to delete the rest, and one that finds every file in use offers nothing. */
export function removalView(t: Translate, state: RemovalDialogState): RemovalView {
  const final = state.mode === 'delete' && !state.finished
  const known = final && !state.unverified && state.deletable !== null
  const partlyUsed = known && state.deletable !== null && state.deletable < state.files
  const blocked = known && state.folders === 0 && state.files > 0 && state.deletable === 0
  const mixed = partlyUsed && !blocked
  const rows = state.finished
    ? [...state.failures.map((p) => problemRow(t, state, p, true)), ...state.skipped.map((p) => problemRow(t, state, p, false))]
    : previewRows(t, state)
  const showHint = !state.finished && !(state.mode === 'delete' && state.entries.some((e) => e.refs.length))
  return {
    title: title(t, state),
    confirmLabel: confirmLabel(t, state, mixed),
    blocked,
    rows,
    more: state.finished ? 0 : Math.max(0, state.entries.length - PREVIEW_ROWS),
    alerts: alertsOf(t, state, blocked, partlyUsed),
    hint: showHint ? t(HINT_KEYS[state.mode]) : null,
  }
}
