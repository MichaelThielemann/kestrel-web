import { computed, onMounted, onUnmounted, reactive, readonly, ref, watch, type Ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { toastDone } from '../actions/steps/notify'
import { worksOnFiles } from '../utils/bulk-files'
import { trashedBeside, trashedFilesUsed, type RestoredEntry } from '../utils/restore-left'
import { createJobPoll, type JobTrouble } from '../utils/bulk-job-poll'
import { bulkJobText, hasOutcomeToShow, isUnderWay, troubleText, verbOf } from '../utils/bulk-jobs'
import { doneText, type BulkVerb } from '../utils/bulk-outcome'
import { findCollection } from '../utils/collections'
import { plainText } from '../utils/display-text'
import { needsLook } from '../utils/restore-notes'
import { rememberTold, wasTold } from '../utils/told-jobs'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs, type BulkJobs, type TrashLeftState } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useBulkUndo, type BulkUndo } from '#kestrel-admin/composables/useBulkUndo'
import { useRestoredCorrections } from '#kestrel-admin/composables/useRestoredCorrections'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** The jobs with what `useBulkJobFollow` adds. */
export interface FollowedJobs extends BulkJobs {
  /** What screen readers hear. */
  announcement: Readonly<Ref<string>>
  /** What a job does, in the words of its collection. */
  verb: (job: BulkJob) => BulkVerb
  undo: BulkUndo
  /** Whether the job is kept for its result: it stored a corrected value, or the trash may still hold something of what it restored. */
  corrected: (job: BulkJob) => boolean
}

const writesEntries = ({ kind }: BulkVerb): boolean => kind !== 'delete' && kind !== 'trash' && kind !== 'purge'

/**
 * Follows the jobs of the account while the component is there: asks for them on mount, on every change of the page and
 * while one is under way. A job that ended with every entry done is told in a toast and removed, unless it can be undone
 * or restored an entry that needs a look. One that wrote entries leaves the notice with its toast until it is read what it
 * corrected in them, which the toast then says too, how many restored ones need a look, and whether the trash still holds
 * other languages or used files of them. It is brought back for those, and kept with its result while it corrected
 * something or the trash holds something or could not be checked.
 * `announcement` says the start, the first failure, every other change of state and a server that is away, but nothing
 * about what the first answer already holds.
 */
export function useBulkJobFollow(): FollowedJobs {
  const jobs = useBulkJobs()
  const undo = useBulkUndo(jobs)
  const { schema } = useSchema()
  const { t, lang } = useT()
  const toast = useToast()
  const route = useRoute()
  const announcement = ref('')
  const verb = (job: BulkJob) => verbOf(job, findCollection(schema.value, job.collection), t, lang.value)
  const say = (job: BulkJob) => {
    announcement.value = plainText(bulkJobText(t, job, verb(job), jobs.notRun(job)).text)
  }

  const sayCounted = (job: BulkJob) => {
    if (isUnderWay(job) || job.failed === 0 || jobs.counted(job) !== undefined) say(job)
    else
      void jobs
        .count(job, true)
        .catch(() => undefined)
        .then(() => say(job))
  }

  const restored = useRestoredCorrections()
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const leftInTrashBy = async (job: BulkJob, entries: readonly RestoredEntry[]): Promise<TrashLeftState | null> => {
    const documents = new Map(entries.map(({ id, documentId }) => [documentId, id]))
    try {
      const rows =
        findCollection(schema.value, job.collection)?.translatable === false
          ? { found: [], partial: false }
          : await trashedBeside(api, capabilities, job.collection, documents)
      if (rows.found.length > 0) return 'left'
      const files = await trashedFilesUsed(api, capabilities, job.collection, new Set(documents.keys()))
      if (files.found.length > 0) return 'left'
      return rows.partial || files.partial ? 'unchecked' : null
    } catch {
      return 'unchecked'
    }
  }
  const reading = new Set<string>()
  const lookedBehind = new Set<string>()
  async function lookBehind(job: BulkJob): Promise<void> {
    const run = `${job.id}:${job.expiresAt ?? ''}`
    if (lookedBehind.has(run)) return
    lookedBehind.add(run)
    const rest = await restored.read(job).then(
      ({ restored: back }) => leftInTrashBy(job, back),
      () => 'unchecked' as const,
    )
    if (rest !== null) jobs.noteTrashLeft(job.id, rest)
  }
  const kept = reactive(new Set<string>())
  const told = reactive(new Map<string, number>())
  let answered = false
  let known = new Map<string, BulkJob>()
  const remember = () => {
    known = new Map(jobs.jobs.value.map((job) => [job.id, job]))
  }

  function announce(): void {
    for (const job of jobs.jobs.value) {
      if (told.has(job.id)) continue
      const before = known.get(job.id)
      if (before === undefined ? isUnderWay(job) : before.state !== job.state) sayCounted(job)
      else if (before?.failed === 0 && job.failed > 0) announcement.value = t('bulkJob.failedCount', { n: job.failed })
    }
    remember()
  }

  function tellDone(job: BulkJob): void {
    toast.success(doneText(t, verb(job), job.done))
    void jobs.remove(job)
  }

  async function tellWritten(job: BulkJob): Promise<void> {
    if (reading.has(job.id)) return
    reading.add(job.id)
    const done = doneText(t, verb(job), job.done)
    const run = `${job.id}:${job.expiresAt ?? ''}`
    const shown = wasTold(run) ? null : (told.get(job.id) ?? toast.success(done))
    if (shown !== null) told.set(job.id, shown)
    try {
      const { entries, notes, restored: back } = await restored.read(job)
      if (needsLook(notes)) {
        jobs.note({ ...job, notes })
        return
      }
      const corrected = restored.noticeOf(job, entries, jobs.origin(job.id))
      const rest = job.action === 'restore' && !worksOnFiles(job) ? await leftInTrashBy(job, back) : null
      if (rest !== null) jobs.noteTrashLeft(job.id, rest)
      if (corrected === null && rest === null) {
        void jobs.remove(job)
        return
      }
      kept.add(job.id)
      told.delete(job.id)
      if (shown === null) return
      if (corrected !== null) {
        toast.dismiss(shown)
        toastDone({ t, toast }, done, corrected)
      }
      rememberTold(run)
    } catch {
      return
    } finally {
      reading.delete(job.id)
    }
  }

  function apply(listed: readonly BulkJob[]): void {
    jobs.apply(listed)
    for (const job of jobs.jobs.value) {
      if (hasOutcomeToShow(job) && told.delete(job.id)) say(job)
      if (hasOutcomeToShow(job) && job.action === 'restore' && !worksOnFiles(job) && !isUnderWay(job))
        void lookBehind(job)
      if (isUnderWay(job) || hasOutcomeToShow(job) || undo.offered(job) || kept.has(job.id)) continue
      if (writesEntries(verb(job))) void tellWritten(job)
      else tellDone(job)
    }
    if (answered) announce()
    else remember()
    answered = true
  }

  function report(trouble: JobTrouble | null): void {
    const before = jobs.trouble.value
    jobs.report(trouble)
    const open = jobs.jobs.value.filter(isUnderWay)
    if (trouble === before || open[0] === undefined) return
    if (trouble === null) say(open[0])
    else announcement.value = plainText(troubleText(t, trouble, open.length))
  }

  const poll = createJobPoll({ read: jobs.read, apply, trouble: report, hidden: () => document.hidden })
  const stopChanges = watch(jobs.changes, () => {
    announce()
    poll.changed()
  })
  const stopRoute = watch(
    () => route.path,
    () => {
      void poll.refresh()
    },
  )

  onMounted(() => {
    document.addEventListener('visibilitychange', poll.wake, { passive: true })
    window.addEventListener('focus', poll.wake, { passive: true })
    void poll.refresh()
  })
  onUnmounted(() => {
    document.removeEventListener('visibilitychange', poll.wake)
    window.removeEventListener('focus', poll.wake)
    stopChanges()
    stopRoute()
    poll.stop()
  })

  return {
    ...jobs,
    shown: computed(() => jobs.shown.value.filter(({ id }) => !told.has(id))),
    announcement: readonly(announcement),
    verb,
    undo,
    corrected: (job) => kept.has(job.id),
  }
}
