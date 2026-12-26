import { onMounted, onUnmounted, readonly, ref, watch, type Ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { createJobPoll, type JobTrouble } from '../utils/bulk-job-poll'
import { bulkJobText, hasOutcomeToShow, isUnderWay, troubleText, verbOf } from '../utils/bulk-jobs'
import { doneText, type BulkVerb } from '../utils/bulk-outcome'
import { findCollection } from '../utils/collections'
import { plainText } from '../utils/display-text'
import { useBulkJobs, type BulkJobs } from '#kestrel-admin/composables/useBulkJobs'
import { useBulkUndo, type BulkUndo } from '#kestrel-admin/composables/useBulkUndo'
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
}

/**
 * Follows the jobs of the account while the component is there: asks for them on mount, on every change of the page and
 * while one is under way. A job that ended with every entry done is told in a toast and removed, unless it can be undone. `announcement` says
 * the start, the first failure, every other change of state and a server that is away, but nothing about what the first
 * answer already holds.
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
  const say = (job: BulkJob) => { announcement.value = plainText(bulkJobText(t, job, verb(job), jobs.notRun(job)).text) }

  const sayCounted = (job: BulkJob) => {
    if (isUnderWay(job) || job.failed === 0 || jobs.counted(job) !== undefined) say(job)
    else void jobs.count(job, true).catch(() => undefined).then(() => say(job))
  }

  let answered = false
  let known = new Map<string, BulkJob>()
  const remember = () => { known = new Map(jobs.jobs.value.map((job) => [job.id, job])) }

  function announce(): void {
    for (const job of jobs.jobs.value) {
      const before = known.get(job.id)
      if (before === undefined ? isUnderWay(job) : before.state !== job.state) sayCounted(job)
      else if (before?.failed === 0 && job.failed > 0) announcement.value = t('bulkJob.failedCount', { n: job.failed })
    }
    remember()
  }

  function apply(listed: readonly BulkJob[]): void {
    jobs.apply(listed)
    for (const job of jobs.jobs.value) {
      if (isUnderWay(job) || hasOutcomeToShow(job) || undo.offered(job)) continue
      toast.success(doneText(t, verb(job), job.done))
      void jobs.remove(job)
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
  const stopChanges = watch(jobs.changes, () => { announce(); poll.changed() })
  const stopRoute = watch(() => route.path, () => { void poll.refresh() })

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

  return { ...jobs, announcement: readonly(announcement), verb, undo }
}
