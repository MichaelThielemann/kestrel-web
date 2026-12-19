import type { ReplicationStatusNote, ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import type { NoticeTone } from './notice-icon'

/** The tone a replication hint is shown in. */
export type ReplicationNoteTone = Extract<NoticeTone, 'warning' | 'error'>

/** A replication hint as the admin shows it: the catalog key of its summary, its tone and the server's text. */
export interface ReplicationNoteView {
  code: string | null
  summaryKey: string
  tone: ReplicationNoteTone
  text: string
}

/** The tone of every note code kestrel reports; the type makes the list follow the codes of the API. */
export const REPLICATION_NOTE_TONES: Readonly<Record<ReplicationStatusNote['code'], ReplicationNoteTone>> = {
  'restore-prepared': 'warning',
  'empty-start': 'warning',
  'sync-behind': 'warning',
  'other-writer': 'warning',
  'database-size': 'warning',
  'lock-heartbeat-failed': 'warning',
  'lock-lost': 'error',
}

function isNoteCode(code: string): code is ReplicationStatusNote['code'] {
  return Object.hasOwn(REPLICATION_NOTE_TONES, code)
}

const GENERIC_SUMMARY = 'replication.noteAction'

/** The summary key and tone of a note code; a code this admin does not know reads as the generic summary in the warning tone. */
export function replicationNoteView(code: string | null, text: string): ReplicationNoteView {
  if (code === null || !isNoteCode(code)) return { code, summaryKey: GENERIC_SUMMARY, tone: 'warning', text }
  return { code, summaryKey: `replication.notes.${code}`, tone: REPLICATION_NOTE_TONES[code], text }
}

/** The hints of a replication status by their codes; a status without `notes` but with a `note` yields that text with the generic summary. */
export function replicationNotes(status: ReplicationStatusWithNote | null | undefined): ReplicationNoteView[] {
  if (!status) return []
  if (Array.isArray(status.notes)) return status.notes.map((n) => replicationNoteView(typeof n.code === 'string' ? n.code : null, n.text))
  return typeof status.note === 'string' && status.note !== '' ? [replicationNoteView(null, status.note)] : []
}

/** The strongest tone among the hints, which the alert that holds them takes. */
export function replicationNotesTone(notes: readonly ReplicationNoteView[]): ReplicationNoteTone {
  return notes.some((n) => n.tone === 'error') ? 'error' : 'warning'
}
