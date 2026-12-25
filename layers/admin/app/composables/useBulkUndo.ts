import { onUnmounted, ref, shallowRef, watch } from 'vue'
import type { BulkJob, BulkJobDetail } from '#kestrel-admin/types/api'
import { toastFailure } from '../actions/steps/notify'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { jobRequestFailure } from '../utils/bulk-jobs'
import { isReversible, makesPublic, undoQuestion } from '../utils/bulk-undo'
import { findCollection } from '../utils/collections'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import type { BulkJobs, JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useBulkStart } from '#kestrel-admin/composables/useBulkStart'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

const FAILURES_READ = 100

/** Undoing a job that moved entries to the trash, by a job that restores them. */
export interface BulkUndo {
  /** Whether the job can be undone. Where every entry failed, that is known once the server has said whether any is in the trash all the same. */
  offered: (job: BulkJob) => boolean
  /** Asks where entries would be public again and starts the restore; resolves with whether it runs. The undone job is dropped then. */
  run: (job: BulkJob) => Promise<boolean>
  /** Whether the undo of the job is being prepared or started. */
  starting: (id: string) => boolean
}

function originOfUndo(origin: JobOrigin | undefined): JobOrigin | undefined {
  if (origin === undefined) return undefined
  return { names: origin.names, documents: Object.fromEntries(Object.keys(origin.names).map((id) => [id, id])) }
}

const countKey = ({ id, done, failed }: BulkJob): string => `${id}|${done}|${failed}`

/** The undo for `jobs`; a start that failed is told in a toast. */
export function useBulkUndo(jobs: BulkJobs): BulkUndo {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { t } = useT()
  const toast = useToast()
  const ask = useConfirmQuestion()
  const bulk = useBulkStart()
  const startingId = ref<string | null>(null)
  const deleted = shallowRef<ReadonlyMap<string, number>>(new Map())
  const counting = new Set<string>()
  const collectionOf = (job: BulkJob) => findCollection(schema.value, job.collection)
  const deletedOf = (job: BulkJob): number | undefined => (job.failed === 0 ? job.done : deleted.value.get(countKey(job)))

  async function count(job: BulkJob, background: boolean): Promise<number> {
    const known = deletedOf(job)
    if (known !== undefined) return known
    let found = job.done
    for (let offset = 0; ; offset += FAILURES_READ) {
      const { failures } = await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: job.id }), { query: { limit: FAILURES_READ, offset }, background })
      found += failures.items.filter((failure) => failure.written === true).length
      if (offset + FAILURES_READ >= failures.total) break
    }
    deleted.value = new Map([...deleted.value, [countKey(job), found]])
    return found
  }

  const stop = watch(jobs.jobs, (listed) => {
    for (const job of listed) {
      if (job.done > 0 || deletedOf(job) !== undefined || counting.has(job.id) || !isReversible(job, collectionOf(job))) continue
      counting.add(job.id)
      void count(job, true).catch(() => undefined).finally(() => counting.delete(job.id))
    }
  }, { immediate: true })
  onUnmounted(stop)

  async function numberFor(job: BulkJob): Promise<number | undefined> {
    startingId.value = job.id
    try {
      return await count(job, false)
    } catch (e) {
      const error = toApiError(e)
      toastFailure({ t, toast }, jobRequestFailure(t, error, t('bulkJob.startFailed')), error)
      return undefined
    } finally {
      startingId.value = null
    }
  }

  async function start(job: BulkJob, confirmed: boolean): Promise<boolean> {
    const origin = originOfUndo(jobs.origin(job.id))
    startingId.value = job.id
    const running = await bulk.start({
      route: collectionOf(job)?.bulk?.restore, entries: [], selection: { kind: 'job', job: job.id },
      ...(confirmed ? { query: { confirmed: 'true' } } : {}), ...(origin === undefined ? {} : { origin }),
    }).finally(() => { startingId.value = null })
    if (running) {
      void jobs.remove(job)
      return true
    }
    const failure = bulk.failure.value
    if (failure !== null) toast[failure.refused ? 'warning' : 'error'](failure.text)
    void jobs.read().then(jobs.apply, () => undefined)
    return false
  }

  return {
    offered: (job) => isReversible(job, collectionOf(job)) && (job.done > 0 || (deletedOf(job) ?? 0) > 0),
    async run(job) {
      const collection = collectionOf(job)
      if (collection === undefined || startingId.value !== null) return false
      const live = jobs.origin(job.id)?.live
      if (!makesPublic(collection, live)) return start(job, false)
      const n = await numberFor(job)
      if (n === undefined || !await ask(undoQuestion(t, job, n, collection, live))) return false
      return start(job, true)
    },
    starting: (id) => startingId.value === id,
  }
}
