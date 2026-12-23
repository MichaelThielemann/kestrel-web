import type { ReplicationStatusNote, ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import type { NoticeTone } from './notice-icon'

/** The tone a replication hint is shown in. */
export type ReplicationNoteTone = Extract<NoticeTone, 'warning' | 'error'>

/** A replication hint as the admin shows it: the catalog key of its summary, its tone and the server's text. */
export interface ReplicationNoteView {
  code: string | null
  summaryKey: string
  /** When the data the note speaks of was saved, in ms since the epoch; only on a note that states it. */
  dataAt?: number
  tone: ReplicationNoteTone
  text: string
}

/** The tone of every note code kestrel reports; the type makes the list follow the codes of the API. */
export const REPLICATION_NOTE_TONES: Readonly<Record<ReplicationStatusNote['code'], ReplicationNoteTone>> = {
  'restore-prepared': 'warning',
  'restore-rejected': 'warning',
  'replica-unused': 'error',
  'restore-applied': 'warning',
  'restore-superseded': 'warning',
  'wal-lost': 'error',
  'earlier-loss': 'warning',
  'files-check-failed': 'warning',
  'empty-start': 'warning',
  'sync-behind': 'warning',
  'other-writer': 'warning',
  'database-size': 'warning',
  'lock-check-failed': 'warning',
  'lock-lost': 'error',
}

function isNoteCode(code: string): code is ReplicationStatusNote['code'] {
  return Object.hasOwn(REPLICATION_NOTE_TONES, code)
}

const DATA_TIME = /holds the data of (\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z)/

const ALONE_SUMMARY = 'replication.noteAction'
const UNKNOWN_SUMMARY = 'replication.notes.unknown'

/** The summary key and tone of a note: `null` stands for the lone `note` of an older kestrel, a code this admin does not know reads as a neutral further hint; both in the warning tone. */
export function replicationNoteView(code: string | null, text: string): ReplicationNoteView {
  if (code === null) return { code, summaryKey: ALONE_SUMMARY, tone: 'warning', text }
  if (!isNoteCode(code)) return { code, summaryKey: UNKNOWN_SUMMARY, tone: 'warning', text }
  const tone = REPLICATION_NOTE_TONES[code]
  const stated = code === 'replica-unused' ? Date.parse(DATA_TIME.exec(text)?.[1] ?? '') : Number.NaN
  if (Number.isNaN(stated)) return { code, summaryKey: `replication.notes.${code}`, tone, text }
  return { code, summaryKey: `replication.notes.${code}.at`, dataAt: stated, tone, text }
}

/** The summary of a note in the admin language, naming the moment of its data where it states one. */
export function replicationNoteSummary(t: (key: string, params?: Record<string, unknown>) => string, view: ReplicationNoteView, formatMoment: (ms: number) => string): string {
  return view.dataAt === undefined ? t(view.summaryKey) : t(view.summaryKey, { at: formatMoment(view.dataAt) })
}

/** The hints of a replication status by their codes; a status without `notes` but with a `note` yields that text alone. */
export function replicationNotes(status: ReplicationStatusWithNote | null | undefined): ReplicationNoteView[] {
  if (!status) return []
  if (Array.isArray(status.notes)) return status.notes.map((n) => replicationNoteView(typeof n.code === 'string' ? n.code : '', n.text))
  return typeof status.note === 'string' && status.note !== '' ? [replicationNoteView(null, status.note)] : []
}

/** The strongest tone among the hints. */
export function replicationNotesTone(notes: readonly ReplicationNoteView[]): ReplicationNoteTone {
  return notes.some((n) => n.tone === 'error') ? 'error' : 'warning'
}

/** The hints of one tone, shown in one box. */
export interface ReplicationNoteGroup {
  tone: ReplicationNoteTone
  notes: ReplicationNoteView[]
}

/** The hints grouped by tone, errors first, leaving out a tone without hints. */
export function replicationNoteGroups(notes: readonly ReplicationNoteView[]): ReplicationNoteGroup[] {
  const tones: readonly ReplicationNoteTone[] = ['error', 'warning']
  return tones.map((tone) => ({ tone, notes: notes.filter((n) => n.tone === tone) })).filter((g) => g.notes.length > 0)
}

/** The catalog key of the title of a box of `count` hints in `tone`, by the plural category of `count`. */
export function replicationNotesTitleKey(tone: ReplicationNoteTone, plural: 'one' | 'other'): string {
  return `replication.${tone === 'error' ? 'errorTitle' : 'noteTitle'}_${plural}`
}
