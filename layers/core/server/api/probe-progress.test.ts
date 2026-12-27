import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstanceHealth } from '@michaelthielemann/kestrel/defineModule'
import type { ProbeDetailsAccess } from '../utils/probe-details'

interface Fakes {
  health: InstanceHealth
  details: ProbeDetailsAccess['details']
}

const fakes = vi.hoisted((): Fakes => ({ health: { ok: true, restartRequired: false, modules: [] }, details: 'all' }))

vi.mock('../plugins/kestrel', () => ({
  getKestrelState: () => ({ state: 'ready' }),
  getKestrel: () => Promise.resolve({ health: () => fakes.health }),
  probeDetailsAccess: (): ProbeDetailsAccess => ({
    details: fakes.details,
    admin: null,
    resolve: () => ({ missingHeader: false }),
    kestrel: () => Promise.resolve(undefined),
  }),
}))

type Handler = (event: unknown) => Promise<unknown>

const isHandler = (value: unknown): value is Handler => typeof value === 'function'

async function answer(load: () => Promise<{ default: unknown }>): Promise<unknown> {
  const route = await load()
  if (!isHandler(route.default)) throw new Error('the route does not export a handler')
  return route.default({ node: { req: { headers: {} } } })
}

const building = (progress: { done: number; total: number; failed?: boolean }): InstanceHealth => ({
  ok: true,
  restartRequired: false,
  modules: [{ module: 'references/default', ok: true, progress: { what: 'reference index', ...progress } }],
})

describe.each(['all', 'admin'] as const)('progress on the probes (probeDetails %s)', (details) => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineEventHandler', (handler: Handler) => handler)
    vi.stubGlobal('setResponseStatus', () => {})
    vi.spyOn(process, 'uptime').mockReturnValue(42)
    fakes.details = details
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    fakes.health = { ok: true, restartRequired: false, modules: [] }
  })

  const uptime = details === 'all' ? { uptimeSeconds: 42 } : {}

  it('names the work and its percentage, never how many entries there are', async () => {
    fakes.health = building({ done: 4800, total: 10000 })
    const progress = [{ what: 'reference index', percent: 48 }]
    expect(await answer(() => import('./health.get'))).toStrictEqual({ ok: true, ...uptime, progress })
    expect(await answer(() => import('./ready.get'))).toStrictEqual({ ready: true, ...uptime, progress })
  })

  it('says that the last attempt failed', async () => {
    fakes.health = building({ done: 1, total: 4, failed: true })
    expect(await answer(() => import('./health.get'))).toStrictEqual({
      ok: true,
      ...uptime,
      progress: [{ what: 'reference index', percent: 25, failed: true }],
    })
  })

  it('says nothing while no work is under way', async () => {
    expect(await answer(() => import('./ready.get'))).toStrictEqual({ ready: true, ...uptime })
  })
})
