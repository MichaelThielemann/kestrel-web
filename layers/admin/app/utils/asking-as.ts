import type { ApiClient } from '../actions/types'

/** `api` itself, or with `background` one whose requests say that no person asked for them. */
export function askingAs(api: ApiClient, background: boolean | undefined): ApiClient {
  return background ? (route, options) => api(route, { ...options, background: true }) : api
}
