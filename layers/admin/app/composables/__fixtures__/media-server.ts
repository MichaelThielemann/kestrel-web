import { ApiError, UNREACHED_MESSAGE } from '#kestrel-core/app/utils/api-error'
import type { ApiErrorDetails, MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import type { ActionDeps } from '../../actions/types'

type Texts = Pick<MediaItem, 'alt' | 'title' | 'description'>

const NONE: Texts = { alt: null, title: null, description: null }

export interface MediaCall {
  method: string
  body: Record<string, unknown>
  expected: number | undefined
}

/** A media item with texts per language on a server that refuses a text sent without `expectedUpdatedAt` and a write for an older version, as `media.expectTexts` and `media.update` do. */
export function mediaServer(texts: Record<string, Partial<Texts>> = {}) {
  const stored = new Map<string, Texts>(Object.entries(texts).map(([locale, own]) => [locale, { ...NONE, ...own }]))
  const calls: MediaCall[] = []
  let base: Omit<MediaItem, keyof Texts> = {
    id: 'a', filename: 'a.jpg', folder: '', contentType: 'image/jpeg', size: 2048, path: '/media/a/a.jpg', available: true,
    createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, textOrigin: { alt: null, description: null, title: null }, width: 800, height: 600,
    variants: [], variantCounts: { done: 0, pending: 0, error: 0, failed: 0 }, focus: null, framing: { focus: null, crops: {}, width: 800, height: 600, ratios: [] },
  }
  let gone = false
  let broken: 'server' | 'connection' | null = null
  let beforeWrite: (() => void) | null = null

  const item = (locale = 'de'): MediaItem => ({ ...base, ...(stored.get(locale) ?? NONE) })
  const refuse = (status: number, code: string, details?: ApiErrorDetails) => new ApiError(status, 'refused by the test server', code, false, undefined, undefined, details)

  /** What somebody else stores meanwhile. */
  function elsewhere(change: Partial<Omit<MediaItem, keyof Texts>> & { locale?: string } & Partial<Texts>) {
    const { locale = 'de', alt, title, description, ...rest } = change
    const own = { ...(stored.get(locale) ?? NONE), ...(alt === undefined ? {} : { alt }), ...(title === undefined ? {} : { title }), ...(description === undefined ? {} : { description }) }
    stored.set(locale, own)
    base = { ...base, ...rest, updatedAt: base.updatedAt + 1 }
  }

  function api(route: unknown, options: { body?: unknown, query?: Record<string, unknown> } = {}): Promise<unknown> {
    const { method } = boundaryCast<{ method: string }>(route, 'json')
    const body = boundaryCast<Record<string, unknown> | undefined>(options.body, 'json') ?? {}
    const locale = typeof body.locale === 'string' ? body.locale : typeof options.query?.locale === 'string' ? options.query.locale : 'de'
    if (method === 'PATCH') {
      const hook = beforeWrite
      beforeWrite = null
      hook?.()
      const expected = options.query?.expectedUpdatedAt
      calls.push({ method, body, expected: typeof expected === 'number' ? expected : undefined })
      if (broken === 'connection') return Promise.reject(new ApiError(0, UNREACHED_MESSAGE, 'NETWORK', true, undefined, undefined, undefined, { reached: false }))
      if (broken === 'server') return Promise.reject(new ApiError(500, 'refused by the test server', 'INTERNAL', false, undefined, undefined, undefined, { requestId: 'req-1' }))
      if (gone) return Promise.reject(refuse(404, 'NOT_FOUND'))
      if (expected === undefined && ['alt', 'title', 'description'].some((key) => key in body)) return Promise.reject(refuse(400, 'VALIDATION'))
      if (expected !== undefined && expected !== base.updatedAt) return Promise.reject(refuse(409, 'CONFLICT', { reason: 'stale', updatedAt: base.updatedAt }))
      const { locale: _, textOrigin: __, alt, title, description, ...rest } = boundaryCast<Partial<MediaItem> & { locale?: string }>(body, 'json')
      elsewhere({ locale, ...(alt === undefined ? {} : { alt }), ...(title === undefined ? {} : { title }), ...(description === undefined ? {} : { description }), ...rest })
      return Promise.resolve(item(locale))
    }
    calls.push({ method, body: {}, expected: undefined })
    return gone ? Promise.reject(refuse(404, 'NOT_FOUND')) : Promise.resolve(item(locale))
  }

  return {
    api,
    item,
    elsewhere,
    calls,
    writes: () => calls.filter((call) => call.method === 'PATCH'),
    remove: () => { gone = true },
    bringBack: () => { gone = false },
    /** Every write from now on fails with an error of the server, or without reaching it. */
    breakDown: (what: 'server' | 'connection' = 'server') => { broken = what },
    /** Runs `change` once, right before the next write reaches the server. */
    onNextWrite: (change: () => void) => { beforeWrite = change },
    capabilities: { has: () => true, route: (name: string) => ({ method: name === 'getMedia' ? 'GET' : 'PATCH', path: `/${name}` }) },
  }
}

export type MediaServer = ReturnType<typeof mediaServer>

/** `deps` with their requests sent to `server`. */
export function onServer(deps: ActionDeps, server: MediaServer): ActionDeps {
  return boundaryCast<ActionDeps>({ ...deps, api: server.api, capabilities: { ...deps.capabilities, ...server.capabilities } }, 'host')
}
