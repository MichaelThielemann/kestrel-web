import type { ReplicationStatusNote, ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import type { NoticeTone } from './notice-icon'

/** The tone a replication hint is shown in. */
export type ReplicationNoteTone = Extract<NoticeTone, 'warning' | 'error'>

/** The facts of a note about an unused replica: moments in ms since the epoch, each only where the note states it. */
export interface UnusedReplica {
  /** When the data restored from the backup was saved. */
  dataAt?: number
  /** The replica generation that was not used, and until when it is kept at least. */
  held?: { generation: string; keptUntil: number }
  /** Set when the replica could not be read at start. */
  unchecked: boolean
}

/** A replication hint as the admin shows it: the catalog key of its summary, its tone and the server's text. */
export interface ReplicationNoteView {
  code: string | null
  summaryKey: string
  /** What the server text of an unused replica states beyond its code. */
  replica?: UnusedReplica
  /** The other generation of a note about a superseded one; `keptUntil` in ms since the epoch, null once the replica no longer holds it. */
  superseded?: { generation: string; keptUntil: number | null }
  /** The database a restore of the backup replaced, where its note names the file it is kept as. */
  previous?: string
  /** Set while the write back of a failed write back note still fails. */
  failing?: boolean
  /** The catalog key of a fix that follows from the facts of the note rather than from its code. */
  fixKey?: string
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
  'write-back-failed': 'error',
  'lock-check-failed': 'warning',
  'lock-lost': 'error',
  'local-start': 'warning',
  'superseded-generation': 'warning',
  'restore-elsewhere': 'warning',
}

function isNoteCode(code: string): code is ReplicationStatusNote['code'] {
  return Object.hasOwn(REPLICATION_NOTE_TONES, code)
}

const ISO = String.raw`(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?Z)`
const DATA_TIME = new RegExp(`holds the data of ${ISO}`)
const GENERATION = /kestrel restore --generation (\S+) of kestrel-ops/
const KEPT_UNTIL = new RegExp(`keeps it at least until ${ISO}`)

function readUnusedReplica(text: string): UnusedReplica {
  const replica: UnusedReplica = { unchecked: text.includes('the replica could not be checked') }
  const dataAt = Date.parse(DATA_TIME.exec(text)?.[1] ?? '')
  if (!Number.isNaN(dataAt)) replica.dataAt = dataAt
  const generation = GENERATION.exec(text)?.[1]
  const keptUntil = Date.parse(KEPT_UNTIL.exec(text)?.[1] ?? '')
  if (generation !== undefined && !Number.isNaN(keptUntil)) replica.held = { generation, keptUntil }
  return replica
}

const KEPT_AS = /the database that was there is kept as (.+?)\. This note goes away/

/** The fix of a write-back failure, where its reason has one. */
export const WRITE_BACK_FIXES: Readonly<Partial<Record<string, string>>> = {
  'storage-full': 'replication.notes.write-back-failed.fix.storage-full',
  'storage-read-only': 'replication.notes.write-back-failed.fix.storage-read-only',
  'storage-access-denied': 'replication.notes.write-back-failed.fix.storage-access-denied',
  'storage-io-failed': 'replication.notes.write-back-failed.fix.storage-io-failed',
}

const WRITE_BACK_SUMMARY = 'replication.notes.write-back-failed'

const WRITE_BACK_SUMMARIES: Readonly<Partial<Record<string, string>>> = {
  'storage-full': 'replication.notes.write-back-failed.storage-full',
  'storage-read-only': 'replication.notes.write-back-failed.storage-read-only',
  'storage-access-denied': 'replication.notes.write-back-failed.storage-access-denied',
  'storage-io-failed': 'replication.notes.write-back-failed.storage-io-failed',
}

/** What a note states beside its code and text. */
export interface ReplicationNoteFacts {
  reason?: string
  failing?: boolean
  superseded?: ReplicationNoteView['superseded']
}

function writeBackSummary({ reason = '', failing }: ReplicationNoteFacts): string {
  if (failing === false) return 'replication.notes.write-back-failed.held'
  return WRITE_BACK_SUMMARIES[reason] ?? WRITE_BACK_SUMMARY
}

const ALONE_SUMMARY = 'replication.noteAction'
const UNKNOWN_SUMMARY = 'replication.notes.unknown'

/** The summary key and tone of a note: `null` stands for the lone `note` of an older kestrel, a code this admin does not know reads as a neutral further hint; both in the warning tone. */
export function replicationNoteView(
  code: string | null,
  text: string,
  facts: ReplicationNoteFacts = {},
): ReplicationNoteView {
  if (code === null) return { code, summaryKey: ALONE_SUMMARY, tone: 'warning', text }
  if (!isNoteCode(code)) return { code, summaryKey: UNKNOWN_SUMMARY, tone: 'warning', text }
  const tone = REPLICATION_NOTE_TONES[code]
  if (code === 'write-back-failed') {
    const reason = facts.reason ?? ''
    const unknownCause =
      facts.failing !== true || Object.hasOwn(WRITE_BACK_SUMMARIES, reason) ? undefined : 'replication.fix.support'
    const fixKey = facts.failing === false ? undefined : (WRITE_BACK_FIXES[reason] ?? unknownCause)
    return {
      code,
      summaryKey: writeBackSummary(facts),
      ...(fixKey === undefined ? {} : { fixKey }),
      ...(facts.failing === true ? { failing: true } : {}),
      tone,
      text,
    }
  }
  if (code === 'superseded-generation')
    return { code, summaryKey: `replication.notes.${code}`, superseded: facts.superseded, tone, text }
  if (code === 'restore-applied')
    return { code, summaryKey: `replication.notes.${code}`, previous: KEPT_AS.exec(text)?.[1], tone, text }
  if (code !== 'replica-unused') return { code, summaryKey: `replication.notes.${code}`, tone, text }
  const replica = readUnusedReplica(text)
  const suffix = replica.dataAt === undefined ? '' : '.at'
  return { code, summaryKey: `replication.notes.${code}${suffix}`, replica, tone, text }
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/** A moment without its milliseconds, which a note has no use for. */
export const wholeSecond = (ms: number): number => ms - (ms % 1000)

/** The first sentence of a note in the admin language: what happened, and why. */
export function replicationNoteLabel(
  t: Translate,
  view: ReplicationNoteView,
  formatMoment: (ms: number) => string,
): string {
  const dataAt = view.replica?.dataAt
  return dataAt === undefined ? t(view.summaryKey) : t(view.summaryKey, { at: formatMoment(wholeSecond(dataAt)) })
}

/** The hints of a replication status by their codes; a status without `notes` but with a `note` yields that text alone. */
export function replicationNotes(status: ReplicationStatusWithNote | null | undefined): ReplicationNoteView[] {
  if (!status) return []
  if (Array.isArray(status.notes))
    return status.notes.map((n) => replicationNoteView(typeof n.code === 'string' ? n.code : '', n.text, noteFacts(n)))
  return typeof status.note === 'string' && status.note !== '' ? [replicationNoteView(null, status.note)] : []
}

function noteFacts(note: ReplicationStatusNote): ReplicationNoteFacts {
  if (note.code === 'superseded-generation' && 'supersededGeneration' in note)
    return { superseded: { generation: note.supersededGeneration, keptUntil: note.keptUntil } }
  if (note.code !== 'write-back-failed') return {}
  return {
    ...('reason' in note ? { reason: note.reason } : {}),
    ...('failing' in note ? { failing: note.failing } : {}),
  }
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
