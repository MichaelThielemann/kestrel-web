import { LAYER_ROUTES } from '#kestrel-core/fixed-routes'
import { isAccountChanged, isOtherAccountStored } from '../utils/account-state'
import type { AdminSchema } from '#kestrel-admin/types/api'
import type { ApiClient, ApiRequestOptions, Translate } from '../actions/types'
import type { ApiRoute } from '../utils/capabilities'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { holdSystemManager } from '../utils/reason-text'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useAccountGuard } from './useAccountGuard'
import { useApi } from '#kestrel-core/app/composables/useApi'
import { useT } from '#kestrel-admin/composables/useT'

export type SchemaOutcome = 'ok' | 'unauthenticated' | 'forbidden' | 'failed'

export interface SchemaState {
  schema: AdminSchema | null
  error: DisplayText | null
  generation: number
  forbidden?: boolean
}

export const SCHEMA_STATE_KEY = 'kestrel-schema'

const MIN_REFRESH_INTERVAL_MS = 1000

interface FetchResult {
  outcome: SchemaOutcome
  schema: AdminSchema | null
  failure?: unknown
}

async function fetchSchema(api: ApiClient): Promise<FetchResult> {
  try {
    const schema = await api<AdminSchema>(LAYER_ROUTES.schema)
    return { outcome: 'ok', schema }
  } catch (e) {
    const err = toApiError(e)
    if (err.reached && err.status === 401) return { outcome: 'unauthenticated', schema: null }
    if (err.reached && err.status === 403) return { outcome: 'forbidden', schema: null }
    return { outcome: 'failed', schema: null, failure: err }
  }
}

interface InFlight {
  generation: number
  answer: Promise<SchemaOutcome>
}

const loadInFlight = new WeakMap<object, InFlight>()

export function loadSchemaInto(
  state: { value: SchemaState },
  api: ApiClient,
  scope: object,
  t: Translate,
): Promise<SchemaOutcome> {
  if (state.value.schema) return Promise.resolve('ok')
  const generation = state.value.generation
  const running = loadInFlight.get(scope)
  if (running?.generation === generation) return running.answer
  const load = fetchSchema(api)
    .then((result) => {
      if (state.value.generation !== generation) return 'ok' as const
      const error =
        result.outcome === 'failed' ? apiErrorDisplay(t, result.failure, t('bootFailure.schemaLoadError')) : null
      holdSystemManager(result.schema?.capabilities?.eventsDeliveryStatus !== undefined)
      state.value = { schema: result.schema, error, generation, forbidden: result.outcome === 'forbidden' }
      return result.outcome
    })
    .finally(() => {
      if (loadInFlight.get(scope)?.answer === load) loadInFlight.delete(scope)
    })
  loadInFlight.set(scope, { generation, answer: load })
  return load
}

const refreshInFlight = new WeakMap<object, InFlight>()
const lastRefreshedAt = new WeakMap<object, number>()

/**
 * Refetches without ever blanking the schema the caller is currently using: the old capabilities
 * stay in effect until the new answer replaces them in one assignment, so a gated view never loses
 * its schema (and unmounts) just because a refresh is in flight. A failed refetch keeps serving the
 * stale schema rather than clearing it; only a real 401 clears (the session itself is gone).
 */
export function refreshSchemaInto(
  state: { value: SchemaState },
  api: ApiClient,
  scope: object,
): Promise<SchemaOutcome> {
  const generation = state.value.generation
  const running = refreshInFlight.get(scope)
  if (running?.generation === generation) return running.answer

  const lastAt = lastRefreshedAt.get(scope) ?? 0
  if (state.value.schema && Date.now() - lastAt < MIN_REFRESH_INTERVAL_MS) return Promise.resolve('ok')

  const refresh = fetchSchema(api)
    .then((result) => {
      lastRefreshedAt.set(scope, Date.now())
      if (state.value.generation !== generation) return 'ok' as const
      if (result.outcome === 'unauthenticated') {
        holdSystemManager(false)
        state.value = { schema: null, error: null, generation }
      } else if (result.outcome === 'ok') {
        holdSystemManager(result.schema?.capabilities?.eventsDeliveryStatus !== undefined)
        state.value = { schema: result.schema, error: null, generation }
      }
      return result.outcome
    })
    .finally(() => {
      if (refreshInFlight.get(scope)?.answer === refresh) refreshInFlight.delete(scope)
    })
  refreshInFlight.set(scope, { generation, answer: refresh })
  return refresh
}

export function useSchema() {
  const state = useState<SchemaState>(SCHEMA_STATE_KEY, () => ({ schema: null, error: null, generation: 0 }))
  const rawApi = useApi()
  const guard = useAccountGuard()
  const api: ApiClient = <T>(route: ApiRoute, options?: ApiRequestOptions): Promise<T> =>
    guard.forAccount()((account) => rawApi<T>(route.path, { ...options, method: route.method, headers: account }))
  const scope = useNuxtApp()
  const site = useRuntimeConfig().app.baseURL
  const { t } = useT()

  function clear(): void {
    holdSystemManager(false)
    state.value = { schema: null, error: null, generation: state.value.generation + 1 }
  }

  return {
    schema: computed(() => state.value.schema),
    error: computed(() => state.value.error),
    forbidden: computed(() => state.value.forbidden === true),
    load: () => loadSchemaInto(state, api, scope, t),
    clear,
    refresh: (): Promise<SchemaOutcome> =>
      isAccountChanged() || isOtherAccountStored(site) ? Promise.resolve('ok') : refreshSchemaInto(state, api, scope),
  }
}
