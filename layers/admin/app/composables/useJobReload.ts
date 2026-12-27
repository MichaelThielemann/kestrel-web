import { onUnmounted, shallowRef, watch } from 'vue'
import { isUnderWay } from '../utils/bulk-jobs'
import { useBulkJobs } from '#kestrel-admin/composables/useBulkJobs'

const GAP_MS = 5000

interface Seen {
  settled: number
  underWay: boolean
}

const written = shallowRef<{ collections: readonly string[] }>({ collections: [] })

/** Has the lists of `collections` read again, for a write made outside their view. */
export function noteWrittenBeside(collections: readonly string[]): void {
  written.value = { collections }
}

/**
 * Reloads a list while a job works on entries of its collection: at most every five seconds, and once when the job has
 * ended. A reload waits while `holding`, so that nothing moves under a selection or an open dialog. `reload` resolves with
 * `false` where it did not use an answer that came while `holding`; it is then due again.
 */
export function useJobReload(opts: {
  collection: () => string
  holding: () => boolean
  reload: (ended: boolean) => Promise<boolean>
}): void {
  const { jobs } = useBulkJobs()
  let seen = snapshot()
  let due: 'progress' | 'end' | null = null
  let busy = false
  let last = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let mounted = true

  function snapshot(): Map<string, Seen> {
    return new Map(
      jobs.value
        .filter((job) => job.collection === opts.collection())
        .map((job) => [job.id, { settled: job.done + job.failed, underWay: isUnderWay(job) }]),
    )
  }

  function plan(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (!mounted || due === null || busy || opts.holding()) return
    timer = setTimeout(
      () => {
        void run()
      },
      due === 'end' ? 0 : Math.max(0, last + GAP_MS - Date.now()),
    )
  }

  async function run(): Promise<void> {
    timer = null
    if (opts.holding()) return
    const ended = due === 'end'
    due = null
    busy = true
    let used = true
    try {
      used = await opts.reload(ended)
    } finally {
      busy = false
      last = Date.now()
      if (!used) due = ended ? 'end' : (due ?? 'progress')
      plan()
    }
  }

  const stopJobs = watch(jobs, () => {
    const now = snapshot()
    for (const [id, before] of seen) {
      const after = now.get(id)
      if (before.underWay && after?.underWay !== true) due = 'end'
      else if (after !== undefined && after.settled !== before.settled) due ??= 'progress'
    }
    seen = now
    plan()
  })
  const stopHolding = watch(opts.holding, plan)
  const stopWritten = watch(written, ({ collections }) => {
    if (!collections.includes(opts.collection())) return
    due = 'end'
    plan()
  })

  onUnmounted(() => {
    mounted = false
    stopJobs()
    stopHolding()
    stopWritten()
    if (timer !== null) clearTimeout(timer)
  })
}
