import { onUnmounted, ref, shallowRef, watch, type Ref } from 'vue'
import type { BulkJob, BulkJobDetail, BulkJobFailure } from '#kestrel-admin/types/api'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { failureDisplay } from '../utils/api-failure'
import { isUnderWay, jobRequestFailure } from '../utils/bulk-jobs'
import type { DisplayText } from '../utils/display-text'
import { correctedEntriesOf, type CorrectedEntries } from '../utils/reported-corrections'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const PAGE = 50

/** The entries of a job that need a look, as far as they are loaded. */
export interface JobResult {
  failures: readonly BulkJobFailure[]
  /** The ids of the entries the job did not reach; empty while it is under way. */
  left: readonly string[]
  /** The entries a restore stored with a corrected text. */
  corrected: CorrectedEntries['items']
  /** How many the server has besides. */
  unloaded: number
}

/**
 * What a job failed on and what it left, page by page, read again whenever its state or its number of failed entries
 * changes. `gone` holds once the server no longer has the job. `onRead` is called with an ended job, as the server
 * answered it, once its whole result is there to look at.
 */
export function useBulkJobResult(job: () => BulkJob | undefined, onRead: (job: BulkJob) => void): {
  result: Readonly<Ref<JobResult | null>>
  loading: Readonly<Ref<boolean>>
  error: Readonly<Ref<DisplayText | null>>
  gone: Readonly<Ref<boolean>>
  loadMore: () => Promise<void>
  reload: () => Promise<void>
} {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const result = shallowRef<JobResult | null>(null)
  const loading = ref(false)
  const error = ref<DisplayText | null>(null)
  const gone = ref(false)
  let wanted = PAGE
  let latest = 0

  async function read(current: BulkJob, mine: number, background: boolean): Promise<JobResult & { job: BulkJob } | null> {
    const failures: BulkJobFailure[] = []
    const left: string[] = []
    const corrected: JobResult['corrected'][number][] = []
    for (let offset = 0; ; offset += PAGE) {
      const page = await api<BulkJobDetail>(capabilities.route('readBulkJob', { id: current.id }), { query: { limit: PAGE, offset }, background })
      if (mine !== latest) return null
      const { items, total } = correctedEntriesOf(page)
      failures.push(...page.failures.items)
      corrected.push(...items)
      if (!isUnderWay(page)) left.push(...page.left.items)
      const end = offset + PAGE
      const unloaded = Math.max(0, page.failures.total - end) + Math.max(0, total - end) + (isUnderWay(page) ? 0 : Math.max(0, page.left.total - end))
      if (unloaded === 0 || end >= wanted) return { failures, left, corrected, unloaded, job: page }
    }
  }

  async function load(background: boolean): Promise<void> {
    const current = job()
    const mine = ++latest
    if (current === undefined) return
    loading.value = true
    try {
      const loaded = await read(current, mine, background)
      if (loaded === null) return
      result.value = loaded
      error.value = null
      if (loaded.unloaded === 0 && !isUnderWay(loaded.job)) onRead(loaded.job)
    } catch (e) {
      if (mine !== latest) return
      const failed = toApiError(e)
      if (failed.status === 404) gone.value = true
      else error.value = failureDisplay(t, jobRequestFailure(t, failed, t('bulkJob.resultFailed')), failed)
    } finally {
      if (mine === latest) loading.value = false
    }
  }

  const stopJob = watch(() => job()?.id, () => {
    result.value = null
    error.value = null
    gone.value = false
    wanted = PAGE
    void load(false)
  }, { immediate: true })
  const stopChange = watch(() => { const current = job(); return current === undefined ? '' : `${current.id}|${current.state}|${current.failed}` }, (now, before) => {
    if (now.split('|')[0] === before.split('|')[0]) void load(true)
  })
  onUnmounted(() => {
    latest += 1
    stopJob()
    stopChange()
  })

  return {
    result, loading, error, gone,
    loadMore: () => { wanted += PAGE; return load(false) },
    reload: () => load(false),
  }
}
