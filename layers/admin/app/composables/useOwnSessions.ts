import type { OwnSession } from '#kestrel-admin/types/api'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useAuth, useSigningOut } from '#kestrel-admin/composables/useAuth'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { allowDiscard } from '#kestrel-admin/composables/useUnsavedGuard'

export type OwnSessionsState = 'idle' | 'loading' | 'ready' | 'failed'

/** The caller's own sessions: list, end one, end all others. Ending the current one signs the caller out. */
export function useOwnSessions() {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const auth = useAuth()
  const signingOut = useSigningOut()
  const sessions = ref<OwnSession[]>([])
  const state = ref<OwnSessionsState>('idle')
  const loadError = shallowRef<unknown>(null)

  async function load(): Promise<void> {
    if (state.value !== 'ready') state.value = 'loading'
    loadError.value = null
    try {
      sessions.value = await api<OwnSession[]>(capabilities.route('listOwnSessions'))
      state.value = 'ready'
    } catch (e) {
      loadError.value = e
      state.value = 'failed'
    }
  }

  async function end(session: OwnSession): Promise<void> {
    await api(capabilities.route('endOwnSession', { id: session.id }))
    if (!session.current) return
    signingOut.value = true
    auth.reset()
    allowDiscard()
    await navigateTo('/admin/login')
  }

  async function endOthers(): Promise<number> {
    const answer = await api<{ ended: number }>(capabilities.route('endOtherSessions'))
    return answer.ended
  }

  function reset(): void {
    state.value = 'idle'
    sessions.value = []
    loadError.value = null
  }

  return { sessions, state, loadError, load, reset, end, endOthers }
}
