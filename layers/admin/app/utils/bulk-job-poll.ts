import type { BulkJob } from '#kestrel-admin/types/api'
import { apiErrorReached, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { isUnderWay } from './bulk-jobs'

/** Why the state of the jobs cannot be read: no answer from the server, an error as its answer, or the session has ended. */
export type JobTrouble = 'away' | 'failing' | 'signedOut'

const POLL_MS = 2000
const REST_MS = 60_000
const SOON_MS = 1000
const MAX_RETRY_MS = 30_000
const TOLD_AFTER = 3

/** What `createJobPoll` works with. */
export interface JobPollPorts {
  read: () => Promise<readonly BulkJob[]>
  apply: (jobs: readonly BulkJob[]) => void
  trouble: (kind: JobTrouble | null) => void
  hidden: () => boolean
}

export interface JobPoll {
  /** Asks now. */
  refresh: () => Promise<void>
  /** After a change made here: an answer still on its way is older than it and is dropped, and the next one is asked for soon. */
  changed: () => void
  /** When the tab becomes visible or hidden, or the window gets the focus. */
  wake: () => void
  stop: () => void
}

/**
 * Asks for the jobs of the account: every two seconds while one is under way, once a minute while all of them rest,
 * not at all otherwise and in a hidden tab. After failures it asks less and less often, at most every 30 seconds, and
 * reports from the third in a row on; an ended session stops it until the person comes back.
 */
export function createJobPoll({ read, apply, trouble, hidden }: JobPollPorts): JobPoll {
  let timer: ReturnType<typeof setTimeout> | null = null
  let nextMs: number | null = null
  let latest = 0
  let failures = 0
  let signedOut = false
  let stopped = false

  function clear(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function schedule(): void {
    clear()
    if (stopped || nextMs === null || hidden()) return
    timer = setTimeout(() => {
      void refresh()
    }, nextMs)
  }

  function answered(jobs: readonly BulkJob[]): void {
    failures = 0
    signedOut = false
    trouble(null)
    const open = jobs.filter(isUnderWay)
    if (open.length > 0) nextMs = open.every((job) => job.rests !== undefined) ? REST_MS : POLL_MS
    apply(jobs)
  }

  function failed(status: number, reached: boolean): void {
    if (status === 401) {
      signedOut = true
      trouble('signedOut')
      return
    }
    if (status === 403 || status === 404) {
      apply([])
      return
    }
    failures += 1
    if (failures >= TOLD_AFTER) trouble(reached ? 'failing' : 'away')
    nextMs = Math.min(POLL_MS * 2 ** (failures - 1), MAX_RETRY_MS)
  }

  async function refresh(): Promise<void> {
    if (stopped) return
    clear()
    nextMs = null
    const mine = ++latest
    try {
      const jobs = await read()
      if (mine !== latest) return
      answered(jobs)
    } catch (e) {
      if (mine !== latest) return
      failed(apiErrorStatus(e), apiErrorReached(e))
    }
    schedule()
  }

  return {
    refresh,
    changed: () => {
      latest += 1
      nextMs = SOON_MS
      schedule()
    },
    wake: () => {
      if (hidden()) clear()
      else if (signedOut || nextMs !== null) void refresh()
    },
    stop: () => {
      stopped = true
      latest += 1
      clear()
    },
  }
}
