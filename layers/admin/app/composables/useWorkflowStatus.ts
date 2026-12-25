import type { Ref } from 'vue'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, errorIdOf, isUnexpectedServerError } from '../utils/api-failure'
import { fixOf, withFix, type DisplayText } from '../utils/display-text'
import { routeFrom } from '../utils/capabilities'
import type { HistoryItem, WorkflowStatus } from '../utils/workflow-transitions'
import { useActionDeps } from './useActionDeps'

export const WORKFLOW_HISTORY_PAGE = 20

/** What the workflow of one entry in one language allows now: its state, the transitions open to the caller and the schedules. */
export function useWorkflowStatus(collection: Ref<AdminCollection | null>, id: string, locale: () => string) {
  const deps = useActionDeps()
  const status = shallowRef<WorkflowStatus | null>(null)
  const failed = ref(false)
  const failure = shallowRef<DisplayText | null>(null)
  const loading = ref(false)
  let request = 0

  const active = computed(() => id !== 'new' && collection.value?.transitions !== undefined && collection.value.workflowStatus !== undefined)

  async function reload(): Promise<void> {
    const capability = collection.value?.workflowStatus
    if (!active.value || capability === undefined) {
      status.value = null
      return
    }
    const mine = ++request
    loading.value = true
    try {
      const read = await deps.api<WorkflowStatus>(routeFrom(capability, { id }), { query: { locale: locale() } })
      if (mine !== request) return
      status.value = read
      failed.value = false
      failure.value = null
    } catch (e) {
      if (mine !== request) return
      status.value = null
      failed.value = true
      const said = apiErrorDisplay(deps.t, e, deps.t('workflow.statusFailed'))
      failure.value = isUnexpectedServerError(toApiError(e)) ? said : withFix(said, fixOf(said) ?? deps.t('workflow.statusFailed.fix'))
    } finally {
      if (mine === request) loading.value = false
    }
  }

  return { status, failed, failure, loading, active, reload }
}

/** Reads the status history of one entry in one language, newest first, a page at a time. */
export function useWorkflowHistory(collection: Ref<AdminCollection | null>, id: string, locale: () => string) {
  const deps = useActionDeps()
  const items = ref<HistoryItem[]>([])
  const total = ref(0)
  const loading = ref(false)
  const failed = ref(false)
  const errorId = ref<string | undefined>(undefined)
  let request = 0

  const hasMore = computed(() => items.value.length < total.value)

  async function load(more: boolean): Promise<void> {
    const capability = collection.value?.workflowHistory
    if (capability === undefined) return
    const mine = ++request
    loading.value = true
    if (!more) failed.value = false
    errorId.value = undefined
    try {
      const page = await deps.api<{ items: HistoryItem[], total: number }>(routeFrom(capability, { id }), {
        query: { locale: locale(), limit: WORKFLOW_HISTORY_PAGE, offset: more ? items.value.length : 0 },
        background: true,
      })
      if (mine !== request) return
      items.value = more ? [...items.value, ...page.items] : page.items
      total.value = page.total
    } catch (e) {
      if (mine === request) {
        failed.value = true
        errorId.value = errorIdOf(toApiError(e))
      }
    } finally {
      if (mine === request) loading.value = false
    }
  }

  return { items, total, loading, failed, errorId, hasMore, reload: () => load(false), loadMore: () => load(true) }
}
