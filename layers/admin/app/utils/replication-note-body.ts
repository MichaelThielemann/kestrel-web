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

/** What to do about a note, in steps. */
export interface ReplicationNoteProcedure {
  title: string
  /** What the copy button of a command of this procedure names. */
  name: string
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
  /** What the note says about stored content; part of the message, never of a fix or a guide. */
  effects: string[]
  /** What to do in one step, where one is likely to help. */
  fix?: string
  facts: ReplicationNoteFact[]
  /** What following the fix or the procedure loses or replaces; shown before the first step, or with the note where it has no procedure. */
  consequences: string[]
  /** That the note does not outlast the next restart. */
  untilRestart?: string
  procedure?: ReplicationNoteProcedure
  /** Whether a short place such as the overview shows the first sentence and the date a value is kept until, and nothing else. */
  brief: boolean
}

type Translate = (key: string, params?: Record<string, unknown>) => string

const steps = (...texts: string[]): ReplicationNoteStep[] => texts.map((text) => ({ text }))

const SENTENCE_END = /(?<=\.) (?=[A-ZÄÖÜ])/

/** What the note of a code has beside its message: what it says about stored content, a fix, whether a short place may leave out the rest of the message and the fix, and whether it counts as something to act on: what still endangers stored content or leaves an ordered restore open, and is not visible elsewhere, counts; a standing state without a failure does not. */
export const NOTE_PARTS: Readonly<
  Record<ReplicationStatusNote['code'], { effect?: true; fix?: true; cut?: true; acts?: true }>
> = {
  'restore-prepared': { effect: true, acts: true },
  'restore-rejected': { effect: true, fix: true, cut: true, acts: true },
  'replica-unused': { cut: true, acts: true },
  'restore-applied': { cut: true },
  'restore-superseded': { cut: true, acts: true },
  'wal-lost': { effect: true, fix: true, acts: true },
  'earlier-loss': { effect: true, fix: true, acts: true },
  'files-check-failed': { fix: true, cut: true },
  'empty-start': { fix: true },
  'sync-behind': { effect: true, acts: true },
  'other-writer': { effect: true, fix: true, acts: true },
  'database-size': {},
  'lock-check-failed': { fix: true, cut: true },
  'lock-lost': { fix: true, acts: true },
  'write-back-failed': { acts: true },
  'local-start': { effect: true, fix: true, acts: true },
  'superseded-generation': { effect: true, acts: true },
  'restore-elsewhere': { effect: true, fix: true, acts: true },
}

const partsOf = (code: string | null) => (code === null ? undefined : new Map(Object.entries(NOTE_PARTS)).get(code))

/** Whether a note counts as something to act on; a superseded generation only as long as the replica keeps it, a failed write back only while it fails. */
export function replicationNoteNeedsAction(view: ReplicationNoteView): boolean {
  if (partsOf(view.code)?.acts !== true) return false
  if (view.code === 'write-back-failed') return view.failing === true
  return view.superseded === undefined || view.superseded.keptUntil !== null
}

const procedure = (t: Translate, title: string, lists: ReplicationNoteList[]): ReplicationNoteProcedure => ({
  title,
  name: t('replication.note.commandFor', { title }),
  lists,
})

const bare = (lead: string): ReplicationNoteBody => ({
  lead,
  more: [],
  effects: [],
  facts: [],
  consequences: [],
  brief: true,
})

function unusedReplica(
  t: Translate,
  view: ReplicationNoteView,
  lead: string,
  formatMoment: (ms: number) => string,
): ReplicationNoteBody {
  const body = bare(lead)
  const held = view.replica?.held
  body.consequences = [t('replication.replicaUnused.loses')]
  if (held) {
    body.facts = [
      { label: t('replication.generation'), value: held.generation, copy: true },
      { label: t('replication.note.keptUntil'), value: formatMoment(wholeSecond(held.keptUntil)), copy: false },
    ]
    body.untilRestart = t('replication.note.untilRestart')
    body.procedure = procedure(t, t('replication.replicaUnused.title'), [
      {
        heading: t('replication.note.sameDisk'),
        steps: steps(
          t('replication.replicaUnused.same0'),
          t('replication.replicaUnused.same1'),
          t('replication.note.restart'),
          t('replication.replicaUnused.same3'),
          t('replication.note.restart'),
        ),
      },
      {
        heading: t('replication.note.ephemeralDisk'),
        steps: [
          ...steps(t('replication.replicaUnused.ephemeral0'), t('replication.replicaUnused.ephemeral1')),
          {
            text: t('replication.replicaUnused.ephemeral2'),
            command: `kestrel restore --generation ${held.generation}`,
          },
        ],
      },
    ])
  } else if (view.replica?.unchecked) {
    body.more = [t('replication.replicaUnused.unchecked')]
    body.untilRestart = t('replication.note.untilRestart')
    body.procedure = procedure(t, t('replication.replicaUnused.checkTitle'), [
      {
        heading: t('replication.note.sameDisk'),
        steps: steps(
          t('replication.note.noteSteps'),
          t('replication.replicaUnused.check1'),
          t('replication.replicaUnused.check2'),
          t('replication.replicaUnused.checkRestore'),
          t('replication.note.restart'),
          t('replication.replicaUnused.check3'),
          t('replication.note.restart'),
        ),
      },
      {
        heading: t('replication.note.ephemeralDisk'),
        steps: steps(
          t('replication.note.noteSteps'),
          t('replication.replicaUnused.check1'),
          t('replication.replicaUnused.ephemeral1'),
          t('replication.replicaUnused.checkEphemeral'),
        ),
      },
    ])
  } else {
    body.more = [t('replication.replicaUnused.details')]
    body.fix = t('replication.fix.replica-unused')
  }
  return body
}

function restoreApplied(t: Translate, view: ReplicationNoteView, lead: string): ReplicationNoteBody {
  const body = bare(lead)
  const path = view.previous
  if (path === undefined) return body
  body.facts = [{ label: t('replication.restoreApplied.file'), value: path, copy: true }]
  body.consequences = [t('replication.restoreApplied.loses')]
  body.untilRestart = t('replication.note.untilRestart')
  body.procedure = procedure(t, t('replication.restoreApplied.title'), [
    {
      steps: steps(
        t('replication.note.noteSteps'),
        t('replication.restoreApplied.step1'),
        t('replication.restoreApplied.step2'),
        t('replication.restoreApplied.step3', { path }),
        t('replication.restoreApplied.step4'),
      ),
    },
  ])
  return body
}

function supersededGeneration(
  t: Translate,
  view: ReplicationNoteView,
  lead: string,
  more: string[],
  formatMoment: (ms: number) => string,
): ReplicationNoteBody {
  const other = view.superseded
  const gone = other?.keptUntil === null
  const body: ReplicationNoteBody = {
    ...bare(lead),
    brief: false,
    more,
    effects: [t(gone ? 'replication.supersededGeneration.gone' : `replication.effect.${view.code}`)],
  }
  if (other === undefined || other.keptUntil === null) return body
  body.facts = [
    { label: t('replication.supersededGeneration.label'), value: other.generation, copy: true },
    { label: t('replication.note.keptUntil'), value: formatMoment(wholeSecond(other.keptUntil)), copy: false },
  ]
  body.fix = t(`replication.fix.${view.code}`)
  body.consequences = [t('replication.supersededGeneration.loses')]
  body.untilRestart = t('replication.note.untilRestart')
  body.procedure = procedure(t, t('replication.supersededGeneration.title'), [
    {
      heading: t('replication.note.sameDisk'),
      steps: steps(
        t('replication.note.noteSteps'),
        t('replication.supersededGeneration.same1'),
        t('replication.note.restart'),
      ),
    },
    {
      heading: t('replication.note.ephemeralDisk'),
      steps: [
        ...steps(t('replication.note.noteSteps')),
        {
          text: t('replication.replicaUnused.ephemeral2'),
          command: `kestrel restore --generation ${other.generation}`,
        },
      ],
    },
  ])
  return body
}

function restoreSuperseded(t: Translate, lead: string): ReplicationNoteBody {
  return {
    ...bare(lead),
    more: [t('replication.restoreSuperseded.applied'), t('replication.restoreSuperseded.kept')],
    consequences: [t('replication.restoreSuperseded.loses')],
    untilRestart: t('replication.note.untilRestart'),
    procedure: procedure(t, t('replication.restoreSuperseded.title'), [
      {
        steps: steps(
          t('replication.note.noteSteps'),
          t('replication.restoreSuperseded.same1'),
          t('replication.note.restart'),
        ),
      },
    ]),
  }
}

/** The parts a note is shown in: structured for the notes that ask for a procedure, else message, effect and fix. */
export function replicationNoteBody(
  t: Translate,
  view: ReplicationNoteView,
  formatMoment: (ms: number) => string,
): ReplicationNoteBody {
  const [lead = '', ...rest] = replicationNoteLabel(t, view, formatMoment).split(SENTENCE_END)
  if (view.code === 'replica-unused') return unusedReplica(t, view, [lead, ...rest].join(' '), formatMoment)
  if (view.code === 'restore-applied') return restoreApplied(t, view, lead)
  if (view.code === 'restore-superseded') return restoreSuperseded(t, lead)
  if (view.code === 'superseded-generation')
    return supersededGeneration(t, view, lead, rest.length ? [rest.join(' ')] : [], formatMoment)
  const parts = partsOf(view.code)
  const own = view.fixKey === undefined ? undefined : t(view.fixKey)
  const fix = parts === undefined ? t('replication.fix.support') : parts.fix ? t(`replication.fix.${view.code}`) : own
  const effects = parts?.effect ? [t(`replication.effect.${view.code}`)] : []
  return { ...bare(lead), more: rest.length ? [rest.join(' ')] : [], effects, fix, brief: parts?.cut === true }
}
