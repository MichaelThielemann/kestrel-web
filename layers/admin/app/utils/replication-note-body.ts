import type { ReplicationStatusNote } from '#kestrel-admin/types/api'
import { replicationNoteLabel, wholeSecond, type ReplicationNoteView } from './replication-notes'

/** One step of a procedure; a command to run stands apart from the words. */
export interface ReplicationNoteStep {
  text: string
  command?: string
}

/** A numbered list of steps, with a heading where the note has more than one. */
export interface ReplicationNoteList {
  heading?: string
  steps: ReplicationNoteStep[]
}

/** What to do about a note, and what doing it loses. */
export interface ReplicationNoteProcedure {
  title: string
  /** What the copy button of a command of this procedure names. */
  name: string
  losses: string[]
  lists: ReplicationNoteList[]
}

/** A value to write down. */
export interface ReplicationNoteFact {
  label: string
  value: string
  copy: boolean
  /** The label where the fact stands without the note around it. */
  briefLabel?: string
}

/** A note in the admin language, in the parts it is shown in. */
export interface ReplicationNoteBody {
  /** What happened and why, in one sentence. */
  lead: string
  more: string[]
  facts: ReplicationNoteFact[]
  factsWarning?: string
  /** What a short place adds where the note is gone after the next restart. */
  briefWarning?: string
  procedure?: ReplicationNoteProcedure
  /** Whether a short place such as the overview shows the first sentence and the date a value is kept until, and nothing else. */
  brief: boolean
}

type Translate = (key: string, params?: Record<string, unknown>) => string

const steps = (...texts: string[]): ReplicationNoteStep[] => texts.map((text) => ({ text }))

const SENTENCE_END = /(?<=\.) (?=[A-ZÄÖÜ])/

const OVERVIEW_REST: Readonly<Record<ReplicationStatusNote['code'], 'cut' | 'shown'>> = {
  'restore-prepared': 'shown',
  'restore-rejected': 'cut',
  'replica-unused': 'cut',
  'restore-applied': 'cut',
  'restore-superseded': 'cut',
  'wal-lost': 'shown',
  'earlier-loss': 'shown',
  'files-check-failed': 'cut',
  'empty-start': 'cut',
  'sync-behind': 'shown',
  'other-writer': 'shown',
  'database-size': 'shown',
  'lock-check-failed': 'cut',
  'lock-lost': 'shown',
}

const mayCut = (code: string | null) => code !== null && new Map<string, string>(Object.entries(OVERVIEW_REST)).get(code) === 'cut'

const procedure = (t: Translate, title: string, losses: string[], lists: ReplicationNoteList[]): ReplicationNoteProcedure =>
  ({ title, name: t('replication.note.commandFor', { title }), losses, lists })

function unusedReplica(t: Translate, view: ReplicationNoteView, lead: string, formatMoment: (ms: number) => string): ReplicationNoteBody {
  const body: ReplicationNoteBody = { lead, more: [], facts: [], briefWarning: t('replication.note.openFirst'), brief: true }
  const held = view.replica?.held
  if (held) {
    body.facts = [
      { label: t('replication.generation'), value: held.generation, copy: true },
      { label: t('replication.note.keptUntil'), briefLabel: t('replication.note.replicaKeptUntil'), value: formatMoment(wholeSecond(held.keptUntil)), copy: false },
    ]
    body.factsWarning = t('replication.note.writeDown')
    body.procedure = procedure(t, t('replication.replicaUnused.title'), [t('replication.replicaUnused.loses')], [
      { heading: t('replication.note.sameDisk'), steps: steps(t('replication.replicaUnused.same1'), t('replication.replicaUnused.same2'), t('replication.replicaUnused.same3')) },
      { heading: t('replication.note.ephemeralDisk'), steps: [...steps(t('replication.replicaUnused.ephemeral0'), t('replication.replicaUnused.ephemeral1')), { text: t('replication.replicaUnused.ephemeral2'), command: `kestrel restore --generation ${held.generation}` }] },
    ])
  }
  else if (view.replica?.unchecked) {
    body.more = [t('replication.replicaUnused.unchecked')]
    body.factsWarning = t('replication.note.writeDownSteps')
    body.procedure = procedure(t, t('replication.replicaUnused.checkTitle'), [], [
      { heading: t('replication.note.sameDisk'), steps: steps(t('replication.replicaUnused.check1'), t('replication.replicaUnused.check2'), t('replication.replicaUnused.checkRestore'), t('replication.replicaUnused.check3')) },
      { heading: t('replication.note.ephemeralDisk'), steps: steps(t('replication.replicaUnused.check1'), t('replication.replicaUnused.ephemeral1'), t('replication.replicaUnused.checkEphemeral')) },
    ])
  }
  else {
    body.more = [t('replication.replicaUnused.details')]
  }
  return body
}

function restoreApplied(t: Translate, view: ReplicationNoteView, lead: string): ReplicationNoteBody {
  const body: ReplicationNoteBody = { lead, more: [], facts: [], brief: mayCut(view.code) }
  const path = view.previous
  if (path === undefined) return body
  body.facts = [{ label: t('replication.restoreApplied.file'), value: path, copy: true }]
  body.factsWarning = t('replication.note.writeDownSteps')
  body.procedure = procedure(t, t('replication.restoreApplied.title'), [t('replication.restoreApplied.loses')], [
    { steps: steps(t('replication.restoreApplied.step1'), t('replication.restoreApplied.step2'), t('replication.restoreApplied.step3', { path }), t('replication.restoreApplied.step4')) },
  ])
  return body
}

function restoreSuperseded(t: Translate, view: ReplicationNoteView, lead: string): ReplicationNoteBody {
  return {
    lead,
    more: [t('replication.restoreSuperseded.applied'), t('replication.restoreSuperseded.kept')],
    facts: [],
    factsWarning: t('replication.note.writeDownSteps'),
    brief: mayCut(view.code),
    procedure: procedure(t, t('replication.restoreSuperseded.title'), [t('replication.restoreSuperseded.loses')], [
      { steps: steps(t('replication.restoreSuperseded.same1'), t('replication.restoreSuperseded.same2')) },
    ]),
  }
}

/** The parts a note is shown in: structured for the notes that ask for a procedure, else the first sentence and the rest. */
export function replicationNoteBody(t: Translate, view: ReplicationNoteView, formatMoment: (ms: number) => string): ReplicationNoteBody {
  const [lead = '', ...rest] = replicationNoteLabel(t, view, formatMoment).split(SENTENCE_END)
  if (view.code === 'replica-unused') return unusedReplica(t, view, [lead, ...rest].join(' '), formatMoment)
  if (view.code === 'restore-applied') return restoreApplied(t, view, lead)
  if (view.code === 'restore-superseded') return restoreSuperseded(t, view, lead)
  return { lead, more: rest.length ? [rest.join(' ')] : [], facts: [], brief: rest.length > 0 && mayCut(view.code) }
}
