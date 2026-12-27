import { computed, onUnmounted, ref } from 'vue'
import { apiErrorDetails } from '#kestrel-core/app/utils/api-error'
import type { TransferReportItem, TransferReportPage } from '../types/api'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { transferFailedDisplay, transferRequestText } from '../utils/transfer'
import { useActionDeps } from './useActionDeps'

const PAGE = 50

/**
 * The entries the export `jobId` was refused for, read page by page from its report: `loadMore` reads the next one, or
 * the same one again after a failure. `foreign` holds once the server says that somebody else created the export, whose
 * report no other try shows.
 */
export function useExportRefusals(jobId: string, areaOf: (area: string) => string) {
  const deps = useActionDeps()
  const items = ref<TransferReportItem[]>([])
  const total = ref(0)
  const loading = ref(false)
  const error = ref<DisplayText | null>(null)
  const foreign = ref(false)
  let disposed = false
  onUnmounted(() => {
    disposed = true
  })

  async function loadMore(): Promise<void> {
    if (loading.value || !deps.capabilities.has('readTransferExportReport')) return
    loading.value = true
    error.value = null
    try {
      const page = await deps.api<TransferReportPage>(
        deps.capabilities.route('readTransferExportReport', { id: jobId }),
        { query: { outcome: 'failed', limit: PAGE, offset: items.value.length } },
      )
      if (disposed) return
      items.value = [...items.value, ...page.items]
      total.value = page.total
    } catch (e) {
      if (disposed) return
      foreign.value = apiErrorDetails(e)?.reason === 'creator'
      error.value = foreign.value
        ? transferFailedDisplay(
            deps.t,
            e,
            deps.t('transfer.error.report'),
            transferRequestText('creator', deps.t, areaOf, 'export'),
          )
        : apiErrorDisplay(deps.t, e, deps.t('transfer.error.report'))
    } finally {
      loading.value = false
    }
  }

  void loadMore()
  return { items, total, left: computed(() => total.value - items.value.length), loading, error, foreign, loadMore }
}
