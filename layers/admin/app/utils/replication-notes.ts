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

const ALONE_SUMMARY = 'replication.noteAction'
const UNKNOWN_SUMMARY = 'replication.notes.unknown'

/** The summary key and tone of a note: `null` stands for the lone `note` of an older kestrel, a code this admin does not know reads as a neutral further hint; both in the warning tone. */
export function replicationNoteView(code: string | null, text: string): ReplicationNoteView {
  if (code === null) return { code, summaryKey: ALONE_SUMMARY, tone: 'warning', text }
  if (!isNoteCode(code)) return { code, summaryKey: UNKNOWN_SUMMARY, tone: 'warning', text }
  const tone = REPLICATION_NOTE_TONES[code]
  if (code !== 'replica-unused') return { code, summaryKey: `replication.notes.${code}`, tone, text }
  const replica = readUnusedReplica(text)
  const suffix = replica.dataAt === undefined ? '' : '.at'
  return { code, summaryKey: `replication.notes.${code}${suffix}`, replica, tone, text }
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The first sentence of a note in the admin language: what happened, and why. */
export function replicationNoteLabel(t: Translate, view: ReplicationNoteView, formatMoment: (ms: number) => string): string {
  const dataAt = view.replica?.dataAt
  return dataAt === undefined ? t(view.summaryKey) : t(view.summaryKey, { at: formatMoment(dataAt) })
}

/** The summary of a note in the admin language, followed for an unused replica by what to do about it. */
export function replicationNoteSummary(t: Translate, view: ReplicationNoteView, formatMoment: (ms: number) => string): string {
  const head = replicationNoteLabel(t, view, formatMoment)
  const { replica } = view
  if (!replica) return head
  if (replica.held) return `${head} ${t('replication.replicaUnused.generation', { generation: replica.held.generation, until: formatMoment(replica.held.keptUntil) })}`
  return `${head} ${t(replica.unchecked ? 'replication.replicaUnused.unchecked' : 'replication.replicaUnused.details')}`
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
