import type { DisplayText } from '../../utils/display-text'
import { vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { capabilityResolver } from '../../utils/capabilities'
import type { ApiRoute, CapabilityResolver } from '../../utils/capabilities'
import type { ActionDeps, ApiRequestOptions } from '../types'
import fullAccessSchemaFixture from '#kestrel-core/server/__fixtures__/admin-schema.json'

/** The playground schema with every capability present and none denied, used to seed `ActionDeps.capabilities` in action tests. */
export const fullAccessSchema: AdminSchema = boundaryCast<AdminSchema>(fullAccessSchemaFixture, 'json')

export const fullAccessCapabilities: CapabilityResolver = capabilityResolver(fullAccessSchema)

/** The capabilities of a deployment without the trash feature: the playground schema with every trash verb removed. */
export const noTrashCapabilities: CapabilityResolver = capabilityResolver({
  ...fullAccessSchema,
  collections: fullAccessSchema.collections.map((collection) => ({
    ...collection,
    capabilities: Object.fromEntries(Object.entries(collection.capabilities ?? {}).filter(([verb]) => !/trash/i.test(verb))),
  })),
})

export interface Call { route: ApiRoute, body?: unknown, query?: unknown }

export function fakeApi(responses: Array<unknown | Error>) {
  const calls: Call[] = []
  function api<T>(route: ApiRoute, options?: ApiRequestOptions): Promise<T> {
    calls.push({ route, body: options?.body, query: options?.query })
    const next = responses.shift()
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(boundaryCast<T>(next, 'json'))
  }
  return { api, calls }
}

export function fakeDeps(responses: Array<unknown | Error> = [], capabilities: CapabilityResolver = fullAccessCapabilities) {
  const { api, calls } = fakeApi(responses)
  const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
  const t = vi.fn((key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key))
  const deps: ActionDeps = { api, t, toast, capabilities }
  return { deps, calls, toast, t }
}

const apartId = (id: string) => ({ text: `error.idSegment:${JSON.stringify({ id })}`, errorId: id })

/** What `failureDisplay` builds under the fake `t` of `fakeDeps` for a failure with this status and error id; an answered 4xx reads as the message alone, a 5xx as `serverFailure`, and either keeps the error id apart. */
export function referencedFailure(message: string, status: number, id?: string): DisplayText {
  if (status >= 400 && status < 500) return message || 'error.refused'
  if (status >= 500) return serverFailure(message || 'error.requestFailed', id)
  if (!id) return message
  return { message: message || 'error.requestFailed', technical: [apartId(id)] }
}

/** What an account that may not manage the system reads under the fake `t` of `fakeDeps` after an unexpected server error, `lead` saying what failed. */
export function serverFailure(lead: string, id?: string): { message: string, fix: string, technical?: { text: string, errorId: string }[] } {
  return { message: ledFailure(lead, 'reason.serverError'), fix: 'reason.details.editor', ...(id ? { technical: [apartId(id)] } : {}) }
}

/** The text `answeredMessage` builds under the fake `t` of `fakeDeps`: `lead` followed by the message of the answer. */
export function ledFailure(lead: string, detail: string): string {
  return `error.detail:${JSON.stringify({ lead, detail })}`
}

/** What an account that may not manage the system reads under the fake `t` of `fakeDeps` for an answer the admin has no wording for. */
export function askFailure<T>(lead: T): { message: T, fix: string, unworded: 'all' } {
  return { message: lead, fix: 'reason.details.editor', unworded: 'all' }
}

/** The notice of a save refused for `marked` fields: the text each shows by its name, its label in words, and the way out. */
export function refusedFields(marked: Record<string, string>, fix = Object.keys(marked).length === 1 ? 'editor.invalidFields.fix_one' : 'editor.invalidFields.fix') {
  const places = Object.keys(marked).map((name) => ({ label: labelInWords(name), pointer: `/${name}` }))
  return { message: `editor.notSaved editor.invalidFields_${places.length === 1 ? 'one' : 'other'}`, lines: Object.entries(marked).map(([name, text]) => `${labelInWords(name)}: ${text}`), fix, places }
}

/** The label of a field without one, as a form names it. */
export const labelInWords = (name: string) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`

/** A `$fetch` error of a request sent with `requestId` that got no answer at all. */
export function unansweredFetchError(requestId: string): Error {
  return Object.assign(new Error('[POST] "/admin/api/x": <no response> Failed to fetch'), {
    name: 'FetchError',
    options: { headers: new Headers({ 'x-request-id': requestId }) },
  })
}

/** What `failureDisplay` builds under the fake `t` of `fakeDeps` for a request without an answer, after `message` when there is one. */
export function noAnswerFailure(message: string, id: string): DisplayText {
  const detail = 'error.unreached'
  return { message: message ? `error.detail:${JSON.stringify({ lead: message, detail })}` : detail, fix: 'error.unreached.fix', technical: [apartId(id)] }
}

/** A catalog sentence with the step under its `.fix` key, as a fake translator words both. */
export function askFix(key: string): { message: string, fix: string } {
  return { message: key, fix: `${key}.fix` }
}
