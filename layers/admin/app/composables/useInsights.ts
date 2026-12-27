import type { DisplayText } from '../utils/display-text'
import type { InsightsLoad, InsightsManifest, InsightsStats } from '#kestrel-admin/types/api'
import { apiErrorCode, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

export type InsightsAvailability = 'unknown' | 'ok' | 'notFound' | 'forbidden' | 'error'

interface InsightsState {
  manifest: InsightsManifest | null
  stats: InsightsStats | null
  load: InsightsLoad | null
  availability: InsightsAvailability
  error: DisplayText | null
  statsError: DisplayText | null
  loadError: DisplayText | null
}

export function availabilityOf(status: number, code: string): InsightsAvailability {
  if (status === 404 || code === 'NOT_FOUND') return 'notFound'
  if (status === 403 || code === 'FORBIDDEN') return 'forbidden'
  return 'error'
}

const INSIGHTS_STATE_KEY = 'kestrel-insights'

function emptyInsightsState(): InsightsState {
  return {
    manifest: null,
    stats: null,
    load: null,
    availability: 'unknown',
    error: null,
    statsError: null,
    loadError: null,
  }
}

/** Called on login/logout/identity change: a second user in the same tab must not see the previous one's cached manifest. */
export function clearInsightsState(): void {
  useState<InsightsState>(INSIGHTS_STATE_KEY, emptyInsightsState).value = emptyInsightsState()
}

export function useInsights() {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const state = useState<InsightsState>(INSIGHTS_STATE_KEY, emptyInsightsState)
  const { t } = useT()

  function fail(e: unknown) {
    state.value.availability = availabilityOf(apiErrorStatus(e), apiErrorCode(e))
    state.value.error = apiErrorDisplay(t, e, t('insights.loadError'))
  }

  async function loadManifest(force = false): Promise<InsightsManifest | null> {
    if (state.value.manifest && !force) return state.value.manifest
    const asked = state.value
    try {
      const m = await api<InsightsManifest>(capabilities.route('insightsManifest'))
      if (state.value !== asked) return null
      state.value.manifest = m
      state.value.availability = 'ok'
      state.value.error = null
      return m
    } catch (e) {
      if (state.value === asked) fail(e)
      return null
    }
  }

  async function loadStats(options: { background?: boolean } = {}): Promise<InsightsStats | null> {
    if (!capabilities.has('insightsStats')) return null
    const asked = state.value
    try {
      const s = await api<InsightsStats>(capabilities.route('insightsStats'), {
        background: options.background === true,
      })
      if (state.value !== asked) return null
      state.value.stats = s
      state.value.statsError = null
      return s
    } catch (e) {
      if (state.value !== asked) return null
      if (state.value.availability !== 'ok') {
        fail(e)
      } else {
        state.value.statsError = apiErrorDisplay(t, e, t('insights.statsLoadError'))
      }
      return null
    }
  }

  async function loadServerLoad(options: { background?: boolean } = {}): Promise<InsightsLoad | null> {
    if (!capabilities.has('insightsLoad')) return null
    const asked = state.value
    try {
      const load = await api<InsightsLoad>(capabilities.route('insightsLoad'), {
        background: options.background === true,
      })
      if (state.value !== asked) return null
      state.value.load = load
      state.value.loadError = null
      return load
    } catch (e) {
      if (state.value === asked) state.value.loadError = apiErrorDisplay(t, e, t('insights.load.loadError'))
      return null
    }
  }

  const manifest = computed(() => state.value.manifest)
  const stats = computed(() => state.value.stats)
  const modules = computed(() => state.value.manifest?.modules ?? [])
  const moduleByName = computed(() => new Map(modules.value.map((m) => [m.name, m])))

  return {
    manifest,
    stats,
    modules,
    moduleByName,
    availability: computed(() => state.value.availability),
    error: computed(() => state.value.error),
    statsError: computed(() => state.value.statsError),
    serverLoad: computed(() => state.value.load),
    serverLoadError: computed(() => state.value.loadError),
    loadManifest,
    loadStats,
    loadServerLoad,
  }
}
