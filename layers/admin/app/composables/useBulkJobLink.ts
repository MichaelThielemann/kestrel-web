import { onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from '#imports'
import type { BulkJobDetail } from '#kestrel-admin/types/api'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { FAILURE_TOAST_MS, toastFailure } from '../actions/steps/notify'
import { heldJob, jobRequestFailure } from '../utils/bulk-jobs'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import type { BulkJobs } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** Opens the result of the job named by the `job` query of a page and drops the parameter. A job the server no longer has, and a failed read, are told in a toast. */
export function useBulkJobLink(jobs: Pick<BulkJobs, 'note'>, open: (id: string) => void): void {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const toast = useToast()
  const route = useRoute()
  const router = useRouter()

  async function openLinked(id: string): Promise<void> {
    await router.replace({ query: Object.fromEntries(Object.entries(route.query).filter(([key]) => key !== 'job')) })
    try {
      jobs.note(heldJob(await api<BulkJobDetail>(capabilities.route('readBulkJob', { id }), { query: { limit: 1 } })))
      open(id)
    } catch (e) {
      const error = toApiError(e)
      if (error.status === 404) toast.warning(t('bulkJob.gone'), FAILURE_TOAST_MS)
      else toastFailure({ t, toast }, jobRequestFailure(t, error, t('bulkJob.resultFailed')), error)
    }
  }

  const stop = watch(
    () => route.query.job,
    (id) => {
      if (typeof id === 'string' && id !== '') void openLinked(id)
    },
    { immediate: true },
  )
  onUnmounted(stop)
}
