import { computed, reactive, type ComputedRef } from 'vue'
import type { BulkJob, BulkJobPage } from '#kestrel-admin/types/api'
import { apiErrorDisplay } from '../utils/api-failure'
import type { JobTrouble } from '../utils/bulk-job-poll'
import { hasOutcomeToShow } from '../utils/bulk-jobs'
import { noteAdminWrite } from '../utils/record-lists'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** What the person asked of a job that the server has not answered yet. */
export type JobRequest = 'cancel' | 'retry' | 'remove'

interface Held {
  jobs: readonly BulkJob[]
  trouble: JobTrouble | null
  asked: Readonly<Record<string, JobRequest>>
  hidden: readonly string[]
  seen: readonly string[]
  removed: readonly string[]
  changes: number
}

const JOBS_READ = 100
const empty = (): Held => ({ jobs: [], trouble: null, asked: {}, hidden: [], seen: [], removed: [], changes: 0 })
const held = reactive<Held>(empty())

const settledOf = (jobs: readonly BulkJob[]): Map<string, number> => new Map(jobs.map((job) => [job.id, job.done + job.failed]))
const sightOf = (job: BulkJob): string => `${job.id}:${job.state}`
const without = (list: readonly string[], id: string): readonly string[] => list.filter((entry) => entry !== id)

/** Forgets every job, for a change of the signed-in user. */
export function clearBulkJobs(): void {
  Object.assign(held, empty())
}

/** The jobs of the signed-in account, shared by every page, and what the person can do with them. */
export interface BulkJobs {
  /** Whether the server runs actions on many entries as jobs. */
  available: ComputedRef<boolean>
  /** Newest first, without those removed here. */
  jobs: ComputedRef<readonly BulkJob[]>
  /** Those the notice shows: not the ones the person has hidden in their present state. */
  shown: ComputedRef<readonly BulkJob[]>
  /** Why the state of the jobs cannot be read right now. */
  trouble: ComputedRef<JobTrouble | null>
  /** Counts the changes made here, after which the state is worth asking for. */
  changes: ComputedRef<number>
  read: () => Promise<readonly BulkJob[]>
  /** Takes over what the server lists. */
  apply: (listed: readonly BulkJob[]) => void
  report: (trouble: JobTrouble | null) => void
  /** Takes over a job the server just answered. */
  note: (job: BulkJob) => void
  requested: (id: string) => JobRequest | undefined
  cancel: (job: BulkJob) => Promise<void>
  /** Runs what failed and can go through, and what the job did not reach. */
  retry: (job: BulkJob) => Promise<void>
  /** Drops an ended job here and on the server. */
  remove: (job: BulkJob) => Promise<void>
  /** The person has opened the result. */
  markSeen: (id: string) => void
  /** Closes the notice of a job: one whose result was seen is removed, any other is hidden until its state changes or the page loads again. */
  close: (job: BulkJob) => Promise<void>
}

/** The jobs that run an action on many entries, with the requests that steer them. A failed request is told in a toast. */
export function useBulkJobs(): BulkJobs {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const toast = useToast()

  const jobs = computed(() => held.jobs)

  function apply(listed: readonly BulkJob[]): void {
    const before = settledOf(held.jobs)
    if (listed.some((job) => before.has(job.id) && before.get(job.id) !== job.done + job.failed)) noteAdminWrite()
    held.jobs = listed.filter((job) => !held.removed.includes(job.id))
  }

  function note(job: BulkJob): void {
    const known = held.jobs.some((entry) => entry.id === job.id)
    held.jobs = known ? held.jobs.map((entry) => (entry.id === job.id ? job : entry)) : [job, ...held.jobs]
    held.changes += 1
  }

  function drop(id: string): void {
    held.removed = [...held.removed, id]
    held.jobs = held.jobs.filter((job) => job.id !== id)
  }

  async function ask(job: BulkJob, request: JobRequest, send: () => Promise<void>): Promise<void> {
    if (held.asked[job.id] !== undefined) return
    held.asked = { ...held.asked, [job.id]: request }
    try {
      await send()
    } catch (e) {
      if (apiErrorStatus(e) === 404) drop(job.id)
      else if (request !== 'remove') toast.error(apiErrorDisplay(t, e, t(request === 'cancel' ? 'bulkJob.cancelFailed' : 'bulkJob.retryFailed')))
      held.changes += 1
    } finally {
      const { [job.id]: _, ...others } = held.asked
      held.asked = others
    }
  }

  const cancel = (job: BulkJob) => ask(job, 'cancel', async () => {
    note(await api<BulkJob>(capabilities.route('cancelBulkJob', { id: job.id })))
  })

  const retry = (job: BulkJob) => ask(job, 'retry', async () => {
    const running = await api<BulkJob>(capabilities.route('retryBulkJob', { id: job.id }))
    held.seen = without(held.seen, job.id)
    note(running)
  })

  const remove = (job: BulkJob) => ask(job, 'remove', async () => {
    drop(job.id)
    await api(capabilities.route('removeBulkJob', { id: job.id }), { background: true })
  })

  return {
    available: computed(() => capabilities.has('listBulkJobs')),
    jobs,
    shown: computed(() => held.jobs.filter((job) => !held.hidden.includes(sightOf(job)))),
    trouble: computed(() => held.trouble),
    changes: computed(() => held.changes),
    read: async () => (await api<BulkJobPage>(capabilities.route('listBulkJobs'), { query: { limit: JOBS_READ }, background: true })).items,
    apply,
    report: (trouble) => { held.trouble = trouble },
    note,
    requested: (id) => held.asked[id],
    cancel,
    retry,
    remove,
    markSeen: (id) => { if (!held.seen.includes(id)) held.seen = [...held.seen, id] },
    close: async (job) => {
      if (hasOutcomeToShow(job) && held.seen.includes(job.id)) await remove(job)
      else held.hidden = [...held.hidden, sightOf(job)]
    },
  }
}
