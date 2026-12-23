import { replicationNoteLabel, type ReplicationNoteView } from './replication-notes'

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
  losses: string[]
  lists: ReplicationNoteList[]
}

/** A value to write down. */
export interface ReplicationNoteFact {
  label: string
  value: string
  copy: boolean
}

/** A note in the admin language, in the parts it is shown in. */
export interface ReplicationNoteBody {
  /** What happened and why, in one sentence. */
  lead: string
  more: string[]
  facts: ReplicationNoteFact[]
  factsWarning?: string
  procedure?: ReplicationNoteProcedure
  /** Whether a short place such as the overview shows the first sentence and the date a value is kept until, and nothing else. */
  brief: boolean
}

type Translate = (key: string, params?: Record<string, unknown>) => string

const steps = (...texts: string[]): ReplicationNoteStep[] => texts.map((text) => ({ text }))

const SENTENCE_END = /(?<=\.) (?=[A-ZÄÖÜ])/

function unusedReplica(t: Translate, view: ReplicationNoteView, lead: string, formatMoment: (ms: number) => string): ReplicationNoteBody {
  const body: ReplicationNoteBody = { lead, more: [], facts: [], brief: true }
  const held = view.replica?.held
  if (held) {
    body.facts = [
      { label: t('replication.generation'), value: held.generation, copy: true },
      { label: t('replication.note.keptUntil'), value: formatMoment(held.keptUntil), copy: false },
    ]
    body.factsWarning = t('replication.note.writeDown')
    body.procedure = {
      title: t('replication.replicaUnused.title'),
      losses: [t('replication.replicaUnused.loses')],
      lists: [
        { heading: t('replication.note.sameDisk'), steps: steps(t('replication.replicaUnused.same1'), t('replication.replicaUnused.same2'), t('replication.replicaUnused.same3')) },
        { heading: t('replication.note.ephemeralDisk'), steps: [{ text: t('replication.replicaUnused.ephemeral1') }, { text: t('replication.replicaUnused.ephemeral2'), command: `kestrel restore --generation ${held.generation}` }] },
      ],
    }
  }
  else if (view.replica?.unchecked) {
    body.more = [t('replication.replicaUnused.unchecked')]
    body.procedure = {
      title: t('replication.replicaUnused.checkTitle'),
      losses: [],
      lists: [{ steps: steps(t('replication.replicaUnused.check1'), t('replication.replicaUnused.check2'), t('replication.replicaUnused.check3')) }],
    }
  }
  else {
    body.more = [t('replication.replicaUnused.details')]
  }
  return body
}

function restoreApplied(t: Translate, lead: string): ReplicationNoteBody {
  return {
    lead,
    more: [t('replication.restoreApplied.kept')],
    facts: [],
    brief: true,
    procedure: {
      title: t('replication.restoreApplied.title'),
      losses: [t('replication.restoreApplied.loses')],
      lists: [{ steps: steps(t('replication.restoreApplied.step1'), t('replication.restoreApplied.step2'), t('replication.restoreApplied.step3'), t('replication.restoreApplied.step4')) }],
    },
  }
}

function restoreSuperseded(t: Translate, lead: string): ReplicationNoteBody {
  return {
    lead,
    more: [t('replication.restoreSuperseded.applied'), t('replication.restoreSuperseded.kept')],
    facts: [],
    brief: true,
    procedure: {
      title: t('replication.restoreSuperseded.title'),
      losses: [t('replication.restoreSuperseded.loses')],
      lists: [
        { heading: t('replication.note.sameDisk'), steps: steps(t('replication.restoreSuperseded.same1'), t('replication.restoreSuperseded.same2')) },
        { heading: t('replication.note.ephemeralDisk'), steps: [{ text: t('replication.restoreSuperseded.ephemeral1'), command: 'kestrel restore --backup <id>' }] },
      ],
    },
  }
}

/** The parts a note is shown in: structured for the notes that ask for a procedure, else the first sentence and the rest. */
export function replicationNoteBody(t: Translate, view: ReplicationNoteView, formatMoment: (ms: number) => string): ReplicationNoteBody {
  const [lead = '', ...rest] = replicationNoteLabel(t, view, formatMoment).split(SENTENCE_END)
  if (view.code === 'replica-unused') return unusedReplica(t, view, [lead, ...rest].join(' '), formatMoment)
  if (view.code === 'restore-applied') return restoreApplied(t, lead)
  if (view.code === 'restore-superseded') return restoreSuperseded(t, lead)
  const brief = rest.length > 0 && view.summaryKey === `replication.notes.${view.code}` && view.code !== 'wal-lost'
  return { lead, more: rest.length ? [rest.join(' ')] : [], facts: [], brief }
}
