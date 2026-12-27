import { computed, reactive, type ComputedRef } from 'vue'
import { outcomeWords, type OutcomeName } from '../utils/api-failure'
import type { BulkJob, BulkJobDetail, BulkJobPage } from '#kestrel-admin/types/api'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from '../utils/capabilities'
import { pauseOf } from '../utils/server-pause'
import { toastFailure, toastFailureText } from '../actions/steps/notify'
import type { CatalogKey } from '../i18n/define'
import type { JobTrouble } from '../utils/bulk-job-poll'
import {
  failedItem,
  hasOutcomeToShow,
  hasRestored,
  heldJob,
  isUnderWay,
  jobRequestFailure,
  removalUnknown,
  type HeldJob,
} from '../utils/bulk-jobs'
import { noteAdminWrite } from '../utils/record-lists'
import type { RestoreNotes } from '../utils/restore-notes'
import { toApiError, type ApiError } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** What the person asked of a job that the server has not answered yet. */
export type JobRequest = 'cancel' | 'retry' | 'remove'

/** What is known of the trash behind a restore: it still holds `left`overs, or it was `unchecked`. */
export type TrashLeftState = 'left' | 'unchecked'

/** What this page knows of a job started here; the server does not tell it. */
export interface JobOrigin {
  /** The names of the entries, by id, as the list showed them. */
  names: Readonly<Record<string, string>>
  /** The content language of the list, for a delete, which holds for every language and sends none. */
  locale?: string
  /** For a delete: how many of the entries were public, where that was known. */
  live?: number
  /** For a restore: the documents the rows of the trash stand for, by the id the job was sent. */
  documents?: Readonly<Record<string, string>>
}

interface Held {
  jobs: readonly HeldJob[]
  trouble: JobTrouble | null
  asked: Readonly<Record<string, JobRequest>>
  hidden: Readonly<Record<string, string>>
  seen: Readonly<Record<string, string>>
  origins: Readonly<Record<string, JobOrigin>>
  counted: Readonly<Record<string, FailureCounts & { run: string }>>
  counting: Readonly<Record<string, { run: string; done: Promise<FailureCounts> }>>
  countedFor: Readonly<Record<string, string>>
  notes: Readonly<Record<string, { run: string; found: RestoreNotes }>>
  removed: readonly string[]
  left: Readonly<Record<string, TrashLeftState>>
  changes: number
}

const JOBS_READ = 100
const empty = (): Held => ({
  jobs: [],
  trouble: null,
  asked: {},
  hidden: {},
  seen: {},
  origins: {},
  counted: {},
  counting: {},
  countedFor: {},
  notes: {},
  removed: [],
  left: {},
  changes: 0,
})
const held = reactive<Held>(empty())

const settledOf = (jobs: readonly BulkJob[]): Map<string, number> =>
  new Map(jobs.map((job) => [job.id, job.done + job.failed]))
const runOf = (job: BulkJob): string =>
  isUnderWay(job) ? '' : `${job.done}/${job.failed}/${job.open}/${job.expiresAt ?? ''}`
const only = <T>(record: Readonly<Record<string, T>>, keep: (id: string) => boolean): Readonly<Record<string, T>> =>
  Object.fromEntries(Object.entries(record).filter(([id]) => keep(id)))
const without = <T>(record: Readonly<Record<string, T>>, id: string): Readonly<Record<string, T>> =>
  only(record, (other) => other !== id)

function hold(jobs: readonly HeldJob[]): void {
  const runs = new Map(jobs.map((job) => [job.id, runOf(job)]))
  held.jobs = jobs
  held.hidden = only(held.hidden, (id) => held.hidden[id] === runs.get(id))
  held.seen = only(held.seen, (id) => held.seen[id] === runs.get(id))
  held.origins = only(held.origins, (id) => runs.has(id))
  held.counted = only(held.counted, (id) => runs.has(id))
  held.countedFor = only(held.countedFor, (id) => runs.has(id))
  held.notes = only(held.notes, (id) => runs.has(id))
  held.left = only(held.left, (id) => runs.has(id))
}

const FAILURES_READ = 100

/** What the failed entries of a job hold besides having failed. */
export interface FailureCounts {
  /** How many the server did not run because it was not ready for them. */
  notRun: number
  /** How many were written all the same. */
  written: number
}

const countedRun = ({ done, failed, open }: BulkJob): string => `${done}|${failed}|${open}`

async function readCounts(
  api: ApiClient,
  capabilities: CapabilityResolver,
  job: BulkJob,
  background: boolean,
): Promise<FailureCounts> {
  const counts = { notRun: 0, written: 0 }
  for (let offset = 0; ; offset += FAILURES_READ) {
    const { failures } = await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: job.id }), {
      query: { limit: FAILURES_READ, offset },
      background,
    })
    for (const failure of failures.items) {
      const item = failedItem(failure)
      if (failure.written !== true && pauseOf(item) !== null) counts.notRun += 1
      if (failure.written === true) counts.written += 1
    }
    if (offset + FAILURES_READ >= failures.total) return counts
  }
}

function countedOf(job: BulkJob): FailureCounts | undefined {
  const found = held.counted[job.id]
  return found?.run === countedRun(job) ? found : undefined
}

async function countFailures(
  api: ApiClient,
  capabilities: CapabilityResolver,
  job: BulkJob,
  background: boolean,
): Promise<FailureCounts> {
  const known = countedOf(job)
  if (known !== undefined) return known
  const run = countedRun(job)
  const under = held.counting[job.id]
  if (under?.run === run) return under.done
  const done = readCounts(api, capabilities, job, background)
    .then((counts) => {
      held.counted = { ...held.counted, [job.id]: { run, ...counts } }
      return counts
    })
    .finally(() => {
      held.counting = without(held.counting, job.id)
    })
  held.counting = { ...held.counting, [job.id]: { run, done } }
  return done
}

async function withNotes(api: ApiClient, capabilities: CapabilityResolver, job: BulkJob): Promise<HeldJob> {
  if (!hasRestored(job) || held.removed.includes(job.id)) return job
  const run = runOf(job)
  const known = held.notes[job.id]
  if (known?.run === run) return { ...job, notes: known.found }
  try {
    const { notes } = heldJob(
      await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: job.id }), {
        query: { limit: 1 },
        background: true,
      }),
    )
    if (notes) held.notes = { ...held.notes, [job.id]: { run, found: notes } }
    return { ...job, notes: notes ?? null }
  } catch {
    return { ...job, notes: null }
  }
}

/** Forgets every job, for a change of the signed-in user. */
export function clearBulkJobs(): void {
  Object.assign(held, empty())
}

/** The jobs of the signed-in account, shared by every page, and what the person can do with them. */
export interface BulkJobs {
  /** Whether the server runs actions on many entries as jobs. */
  available: ComputedRef<boolean>
  /** Newest first, without those removed here. */
  jobs: ComputedRef<readonly HeldJob[]>
  /** Those the notice shows: not the ones the person has closed, until they end or run again or the page is loaded again. */
  shown: ComputedRef<readonly HeldJob[]>
  /** Why the state of the jobs cannot be read right now. */
  trouble: ComputedRef<JobTrouble | null>
  /** Counts the changes made here, after which the state is worth asking for. */
  changes: ComputedRef<number>
  /** What the server lists, each ended restore with how many of its entries need a look. */
  read: () => Promise<readonly HeldJob[]>
  /** Takes over what the server lists. */
  apply: (listed: readonly HeldJob[]) => void
  report: (trouble: JobTrouble | null) => void
  /** Takes over a job the server just answered, with what the page knows of one started here. */
  note: (job: HeldJob, origin?: JobOrigin) => void
  origin: (id: string) => JobOrigin | undefined
  /** What the trash still holds of what a restore job brought back, as far as it was looked at. */
  trashLeft: (id: string) => TrashLeftState | undefined
  noteTrashLeft: (id: string, state: TrashLeftState | null) => void
  /** How many of the failed entries of an ended job the server did not run; 0 while that is not counted. */
  notRun: (job: BulkJob) => number
  /** What the failed entries of the job hold; undefined while they are not read. */
  counted: (job: BulkJob) => FailureCounts | undefined
  /** Reads the failed entries of the job once for each of its runs and counts them. */
  count: (job: BulkJob, background: boolean) => Promise<FailureCounts>
  requested: (id: string) => JobRequest | undefined
  cancel: (job: BulkJob) => Promise<void>
  /** Runs what failed and can go through, and what the job did not reach. */
  retry: (job: BulkJob) => Promise<void>
  /** Drops an ended job here and on the server. */
  remove: (job: BulkJob) => Promise<void>
  /** `remove` as the person asked for it: only once the server has done so, and not when the job has run again elsewhere since. */
  discard: (job: BulkJob) => Promise<void>
  /** Drops a job here that the server no longer has. */
  lost: (id: string) => void
  /** The person had the whole result to look at. */
  markSeen: (job: BulkJob) => void
  /**
   * Hides the notice of a job until this page is loaded again. One that failed on nothing, or whose result was seen, is removed on the server too,
   * unless entries are left or can be tried again, or the job has run again elsewhere since.
   */
  close: (job: BulkJob) => Promise<void>
}

/** The jobs that run an action on many entries, with the requests that steer them. A failed request is told in a toast. */
export function useBulkJobs(): BulkJobs {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const toast = useToast()

  const jobs = computed(() => held.jobs)

  function apply(listed: readonly HeldJob[]): void {
    const before = settledOf(held.jobs)
    if (listed.some((job) => before.has(job.id) && before.get(job.id) !== job.done + job.failed)) noteAdminWrite()
    hold(listed.filter((job) => !held.removed.includes(job.id)))
  }

  function note(job: HeldJob, origin?: JobOrigin): void {
    if (origin !== undefined) held.origins = { ...held.origins, [job.id]: origin }
    if (job.notes) held.notes = { ...held.notes, [job.id]: { run: runOf(job), found: job.notes } }
    const known = held.jobs.some((entry) => entry.id === job.id)
    hold(known ? held.jobs.map((entry) => (entry.id === job.id ? job : entry)) : [job, ...held.jobs])
    held.changes += 1
  }

  function drop(id: string): void {
    held.removed = [...held.removed, id]
    hold(held.jobs.filter((job) => job.id !== id))
  }

  async function ask(
    job: BulkJob,
    request: JobRequest,
    send: () => Promise<void>,
    failed?: (error: ApiError) => void,
  ): Promise<void> {
    if (held.asked[job.id] !== undefined) return
    held.asked = { ...held.asked, [job.id]: request }
    try {
      await send()
    } catch (e) {
      const error = toApiError(e)
      if (error.status === 404) drop(job.id)
      else failed?.(error)
      held.changes += 1
    } finally {
      held.asked = without(held.asked, job.id)
    }
  }

  const refused = (lead: CatalogKey, write: OutcomeName) => (error: ApiError) => {
    toastFailure({ t, toast }, jobRequestFailure(t, error, t(lead)), { ...error, outcome: outcomeWords(t, write) })
  }

  const cancel = (job: BulkJob) =>
    ask(
      job,
      'cancel',
      async () => {
        note(await api<BulkJob>(capabilities.route('cancelBulkJob', { id: job.id })))
      },
      refused('bulkJob.cancelFailed', 'jobCancel'),
    )

  const retry = (job: BulkJob) =>
    ask(
      job,
      'retry',
      async () => {
        note(await api<BulkJob>(capabilities.route('retryBulkJob', { id: job.id })))
      },
      refused('bulkJob.retryFailed', 'jobRetry'),
    )

  const remove = (job: BulkJob) =>
    ask(job, 'remove', async () => {
      drop(job.id)
      await api(capabilities.route('removeBulkJob', { id: job.id }), { background: true })
    })

  const settled = (job: HeldJob): boolean =>
    !isUnderWay(job) &&
    job.open === 0 &&
    job.retryable === 0 &&
    (held.seen[job.id] === runOf(job) || (job.notes !== null && !hasOutcomeToShow(job)))

  const removeUnchanged = (job: BulkJob, background: boolean) => {
    let removing = false
    const failed = (error: ApiError) => {
      if (removing && !error.reached) toastFailureText({ toast }, removalUnknown(t, error), error)
      else refused('bulkJob.removeFailed', 'jobRemove')(error)
    }
    return ask(
      job,
      'remove',
      async () => {
        const now = await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: job.id }), {
          query: { limit: 1 },
          background,
        })
        if (runOf(now) !== runOf(job)) {
          note(heldJob(now))
          return
        }
        removing = true
        await api(capabilities.route('removeBulkJob', { id: job.id }), { background })
        drop(job.id)
      },
      background ? undefined : failed,
    )
  }

  return {
    available: computed(() => capabilities.has('listBulkJobs')),
    jobs,
    shown: computed(() => held.jobs.filter((job) => held.hidden[job.id] !== runOf(job))),
    trouble: computed(() => held.trouble),
    changes: computed(() => held.changes),
    read: async () => {
      const { items } = await api<BulkJobPage>(capabilities.route('listBulkJobs'), {
        query: { limit: JOBS_READ },
        background: true,
      })
      for (const job of items) {
        const run = countedRun(job)
        if (isUnderWay(job) || job.failed === 0 || held.countedFor[job.id] === run) continue
        held.countedFor = { ...held.countedFor, [job.id]: run }
        void countFailures(api, capabilities, job, true).catch(() => undefined)
      }
      return Promise.all(items.map((job) => withNotes(api, capabilities, job)))
    },
    apply,
    report: (trouble) => {
      held.trouble = trouble
    },
    note,
    origin: (id) => held.origins[id],
    trashLeft: (id) => held.left[id],
    noteTrashLeft: (id, state) => {
      held.left = state === null ? without(held.left, id) : { ...held.left, [id]: state }
    },
    notRun: (job) => (isUnderWay(job) ? 0 : (countedOf(job)?.notRun ?? 0)),
    counted: countedOf,
    count: (job, background) => countFailures(api, capabilities, job, background),
    requested: (id) => held.asked[id],
    cancel,
    retry,
    remove,
    discard: (job) => removeUnchanged(job, false),
    lost: drop,
    markSeen: (job) => {
      held.seen = { ...held.seen, [job.id]: runOf(job) }
    },
    close: async (job) => {
      held.hidden = { ...held.hidden, [job.id]: runOf(job) }
      if (settled(job)) await removeUnchanged(job, true)
    },
  }
}
