import type { StartFailure } from '../composables/useBulkStart'
import type { TrashMore } from '../composables/useTrashFollowUp'
import type { TrashProblem } from './collection-trash'
import type { DisplayText, FailureParts } from './display-text'
import type { ReferrersRead } from './references'
import type { RestoredNotice } from './restore-notes'
import type { UsedRow } from '../actions/collectionTrash'
import type { TrashReturn } from './trash-draft'

/** What the trash dialog asks for or reports: a final delete of chosen rows, emptying the trash, the rows a restore left to confirm, the rows a restore could not bring back, what else in the trash belongs to a restored entry, or how far a delete for good got before it stopped, failed or left what is in use. */
export interface TrashDialogState {
  mode: 'purge' | 'empty' | 'restore' | 'problems' | 'outcome' | 'more'
  /** For `restore`, each row also says what its entry comes back as and, where the entry itself is the reason, why and what to do; with `omits` it says which parts the entry comes back without. */
  rows: {
    id: string
    name: string
    locales: string[]
    translation?: boolean
    use?: ReferrersRead
    omits?: boolean
    comesBack?: TrashReturn
    message?: FailureParts
  }[]
  total: number
  /** For `problems`: how many rows the restore ran over, and how many of them came back at all. */
  attempted: number
  restored: number
  /** For `restore`: the name of the only entry that already came back. */
  restoredName?: string
  /** For `restore`: how many entries the next question is about, which follows whatever the answer to this one is. */
  next?: number
  /** For `problems`: what to say about the restored rows that were live and came back in another state for another reason than `gaps`. */
  offline: RestoredNotice | null
  progress: { done: number; total: number } | null
  stoppable: boolean
  /** For `outcome`: how many entries were deleted and how many stayed, whether the run was stopped, and the text of the failure that ended it. */
  outcome: { purged: number; remaining: number; failure: DisplayText | null; cancelled: boolean } | null
  problems: TrashProblem[]
  /** For `problems`: what to say about the required fields the restored entries leave empty. */
  gaps: RestoredNotice | null
  /** For `problems`: which restored entries hold values their choices do not offer. */
  unoffered: RestoredNotice | null
  /** For `problems`: which restored entries hold something there is no field for any more. */
  undeclared: RestoredNotice | null
  /** For `problems`: which choices of the restored entries came back as another one. */
  replaced: RestoredNotice | null
  /** For `restore`: how to keep what the rows come back without, said once for several of them. */
  fix?: string
  /** For `restore` as a job, which cannot tell beforehand: entries with empty required fields come back as drafts. */
  emptyNote: boolean
  /** For `purge`: whether it is still being looked up what uses the rows, and whether that failed. */
  checking: boolean
  unverified: boolean
  /** For `outcome`: the rows that stayed because entries use them, with how many the server counted, and whether this account may delete them all the same. */
  used: UsedRow[]
  offered: boolean
  /** For `more`: what the restore left. */
  more: TrashMore | null
  /** For `restore`: why the job was not created. */
  startFailure: StartFailure | null
  finished: boolean
}

/** A dialog of `mode` with nothing to say yet but `init`. */
export function dialogState(mode: TrashDialogState['mode'], init: Partial<TrashDialogState> = {}): TrashDialogState {
  return {
    mode,
    rows: [],
    total: 0,
    attempted: 0,
    restored: 0,
    offline: null,
    progress: null,
    stoppable: false,
    outcome: null,
    problems: [],
    gaps: null,
    unoffered: null,
    undeclared: null,
    replaced: null,
    emptyNote: false,
    checking: false,
    unverified: false,
    used: [],
    offered: false,
    more: null,
    startFailure: null,
    finished: false,
    ...init,
  }
}
