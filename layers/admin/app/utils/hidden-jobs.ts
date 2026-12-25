import type { BulkJob } from '#kestrel-admin/types/api'
import { isUnderWay } from './bulk-jobs'

/** The jobs whose notice the person has closed, by id, each with its counts at that time; empty counts for one under way. */
export type HiddenJobs = Readonly<Record<string, string>>

/** The `localStorage` key that keeps them in this browser as JSON, until the server no longer lists the job for whoever is signed in. */
export const HIDDEN_JOBS_KEY = 'kestrel-bulk-hidden'

/** What `HiddenJobs` keeps of a job; it differs once the job has ended, runs again or ended otherwise. */
export const countsOf = (job: BulkJob): string => (isUnderWay(job) ? '' : `${job.done}/${job.failed}/${job.open}`)

/** `hidden` without the jobs that have changed, and where `listed` is all the server has also without those it lacks. */
export function stillHidden(hidden: HiddenJobs, listed: readonly BulkJob[], all: boolean): HiddenJobs {
  const counts = new Map(listed.map((job) => [job.id, countsOf(job)]))
  return Object.fromEntries(Object.entries(hidden).filter(([id, was]) => (counts.has(id) ? counts.get(id) === was : !all)))
}

/** What this browser keeps; nothing where storage is unavailable. */
export function readHiddenJobs(): HiddenJobs {
  if (!import.meta.client) return {}
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(HIDDEN_JOBS_KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}

export function storeHiddenJobs(hidden: HiddenJobs): void {
  if (!import.meta.client) return
  try {
    if (Object.keys(hidden).length === 0) localStorage.removeItem(HIDDEN_JOBS_KEY)
    else localStorage.setItem(HIDDEN_JOBS_KEY, JSON.stringify(hidden))
  } catch {
    return
  }
}
