import type { DisplayText } from '../utils/display-text'
import { ref } from 'vue'
import type { AutoRedirect } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'
import { toastFailure } from '../actions/steps/notify'
import { answeredMessage, apiErrorDisplay, outcomeWords } from '../utils/api-failure'
import { toApiError } from '#kestrel-core/app/utils/api-error'

/** The automatic redirects `redirects-default` keeps for moved documents, and removing one of them. */
export function useAutoRedirects(deps: ActionDeps) {
  const items = ref<AutoRedirect[]>([])
  const loading = ref(false)
  const error = ref<DisplayText>('')
  const removing = ref<string | null>(null)
  let run = 0

  async function load(): Promise<void> {
    if (!deps.capabilities.has('listAutoRedirects')) return
    const current = ++run
    loading.value = true
    try {
      const listed = await deps.api<AutoRedirect[]>(deps.capabilities.route('listAutoRedirects'))
      if (current !== run) return
      items.value = listed
      error.value = ''
    } catch (e) {
      if (current === run) error.value = apiErrorDisplay(deps.t, e, deps.t('redirects.auto.loadError'))
    } finally {
      if (current === run) loading.value = false
    }
  }

  async function remove(from: string): Promise<void> {
    if (removing.value !== null) return
    removing.value = from
    try {
      await deps.api(deps.capabilities.route('removeAutoRedirect', { path: from.replace(/^\/+/, '') }))
      deps.toast.success(deps.t('redirects.auto.removed', { from }))
      await load()
    } catch (e) {
      const err = toApiError(e)
      toastFailure(deps, answeredMessage(deps.t, err, deps.t('redirects.auto.removeFailed', { from })), {
        ...err,
        outcome: outcomeWords(deps.t, 'redirectRemove', { from }),
      })
    } finally {
      removing.value = null
    }
  }

  return { items, loading, error, removing, load, remove }
}
