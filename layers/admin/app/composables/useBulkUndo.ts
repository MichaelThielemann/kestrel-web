import { ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { isUndoable, undoQuestion } from '../utils/bulk-undo'
import { findCollection } from '../utils/collections'
import type { BulkJobs, JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useBulkStart } from '#kestrel-admin/composables/useBulkStart'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** Undoing a job that moved entries to the trash, by a job that restores them. */
export interface BulkUndo {
  /** Whether the job can be undone. */
  offered: (job: BulkJob) => boolean
  /** Asks where entries would be public again and starts the restore; resolves with whether it runs. The undone job is dropped then. */
  run: (job: BulkJob) => Promise<boolean>
  /** Whether the undo of the job is being started. */
  starting: (id: string) => boolean
}

function originOfUndo(origin: JobOrigin | undefined): JobOrigin | undefined {
  if (origin === undefined) return undefined
  return { names: origin.names, documents: Object.fromEntries(Object.keys(origin.names).map((id) => [id, id])) }
}

/** The undo for `jobs`; a start that failed is told in a toast. */
export function useBulkUndo(jobs: BulkJobs): BulkUndo {
  const { schema } = useSchema()
  const { t } = useT()
  const toast = useToast()
  const ask = useConfirmQuestion()
  const bulk = useBulkStart()
  const startingId = ref<string | null>(null)
  const collectionOf = (job: BulkJob) => findCollection(schema.value, job.collection)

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
    offered: (job) => isUndoable(job, collectionOf(job)),
    async run(job) {
      const collection = collectionOf(job)
      if (collection === undefined || startingId.value !== null) return false
      const question = undoQuestion(t, job, collection, jobs.origin(job.id)?.live)
      if (question !== null && !await ask(question)) return false
      return start(job, question !== null)
    },
    starting: (id) => startingId.value === id,
  }
}
