import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InstanceHealth } from '@michaelthielemann/kestrel/defineModule'
import type { KestrelStatus } from '../utils/boot-failure'
import { parseAllowlist } from '../utils/ip-allowlist'
import type { ProbeDetailsAccess } from '../utils/probe-details'

interface Fakes {
  healthy: InstanceHealth
  status: KestrelStatus
  health: InstanceHealth
  access: ProbeDetailsAccess | undefined
}

const fakes = vi.hoisted((): Fakes => {
  const healthy: InstanceHealth = { ok: true, restartRequired: false, modules: [] }
  return { healthy, status: { state: 'ready' }, health: healthy, access: undefined }
})

vi.mock('../plugins/kestrel', () => ({
  getKestrelState: () => fakes.status,
  getKestrel: () => Promise.resolve({ health: () => fakes.health }),
  probeDetailsAccess: (): ProbeDetailsAccess =>
    fakes.access ?? {
      details: 'all',
      admin: null,
      resolve: () => ({ missingHeader: false }),
      kestrel: () => Promise.resolve(undefined),
    },
}))

vi.mock('../utils/ip-allowlist', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/ip-allowlist')>()),
  probeBody: (_event: unknown, body: object) => body,
}))

type Handler = (event: unknown) => Promise<unknown>

function isHandler(value: unknown): value is Handler {
  return typeof value === 'function'
}

async function handlerOf(load: () => Promise<{ default: unknown }>): Promise<Handler> {
  const route = await load()
  if (!isHandler(route.default)) throw new Error('the route does not export a handler')
  return route.default
}

describe('probe uptime', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineEventHandler', (handler: Handler) => handler)
    vi.stubGlobal('setResponseStatus', () => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    fakes.status = { state: 'ready' }
    fakes.health = fakes.healthy
    fakes.access = undefined
  })

  it('counts /api/health and /api/ready from the start of the process, not from the first request to the route', async () => {
    vi.spyOn(process, 'uptime').mockReturnValue(42.7)
    const health = await handlerOf(() => import('./health.get'))
    const ready = await handlerOf(() => import('./ready.get'))

    expect(await health({})).toEqual({ ok: true, uptimeSeconds: 42 })
    expect(await ready({})).toEqual({ ready: true, uptimeSeconds: 42 })
  })

  it('answers HEAD on /api/health and /api/ready with the handler of the GET', async () => {
    vi.spyOn(process, 'uptime').mockReturnValue(7)
    const healthHead = await handlerOf(() => import('./health.head'))
    const readyHead = await handlerOf(() => import('./ready.head'))

    expect(healthHead).toBe(await handlerOf(() => import('./health.get')))
    expect(readyHead).toBe(await handlerOf(() => import('./ready.get')))
    expect(await healthHead({})).toEqual({ ok: true, uptimeSeconds: 7 })
    expect(await readyHead({})).toEqual({ ready: true, uptimeSeconds: 7 })
  })
})

const LOCK_REASON =
  'the instance lock /srv/app/data/kestrel.db.instance-lock was deleted; this process no longer holds the database alone'
const DEGRADED: InstanceHealth = {
  ok: false,
  restartRequired: false,
  modules: [{ module: 'persistence/sqlite', ok: false, reason: 'rollback failed', restartRequired: false }],
}
const LOCK_LOST: InstanceHealth = {
  ok: false,
  restartRequired: true,
  modules: [{ module: 'persistence/sqlite', ok: false, reason: LOCK_REASON, restartRequired: true }],
}

function probeEvent(peer: string, headers: Record<string, string> = {}): unknown {
  return { node: { req: { headers, socket: { remoteAddress: peer } } } }
}

function adminAccess(runStatus: number | Error, ran: string[] = []): ProbeDetailsAccess {
  return {
    details: 'admin',
    admin: parseAllowlist('10.0.0.0/8'),
    resolve: (req) => ({ ip: req.socket?.remoteAddress, missingHeader: false }),
    kestrel: () =>
      Promise.resolve({
        run: (pipeline) => {
          ran.push(pipeline)
          return runStatus instanceof Error
            ? Promise.reject(runStatus)
            : Promise.resolve({ runId: 'run-1', status: runStatus })
        },
      }),
  }
}

describe('probe details', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineEventHandler', (handler: Handler) => handler)
    vi.stubGlobal('setResponseStatus', () => {})
    vi.spyOn(process, 'uptime').mockReturnValue(5)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    fakes.status = { state: 'ready' }
    fakes.health = fakes.healthy
    fakes.access = undefined
  })

  it('name the module and its reason with probeDetails all', async () => {
    fakes.health = DEGRADED
    expect(await (await handlerOf(() => import('./ready.get')))(probeEvent('203.0.113.9'))).toEqual({
      ready: false,
      state: 'degraded',
      error: 'persistence/sqlite: rollback failed',
      code: 'degraded',
    })
    fakes.health = LOCK_LOST
    expect(await (await handlerOf(() => import('./health.get')))(probeEvent('203.0.113.9'))).toEqual({
      ok: false,
      error: `persistence/sqlite: ${LOCK_REASON}`,
      uptimeSeconds: 5,
    })
  })

  it('leave out error, state, module names and paths for a caller outside the admin list with probeDetails admin', async () => {
    const ran: string[] = []
    fakes.access = adminAccess(200, ran)
    fakes.health = DEGRADED
    expect(await (await handlerOf(() => import('./ready.get')))(probeEvent('203.0.113.9'))).toEqual({
      ready: false,
      code: 'degraded',
    })
    fakes.health = LOCK_LOST
    expect(await (await handlerOf(() => import('./health.get')))(probeEvent('203.0.113.9'))).toEqual({ ok: false })
    fakes.health = fakes.healthy
    expect(await (await handlerOf(() => import('./ready.get')))(probeEvent('203.0.113.9'))).toEqual({ ready: true })
    expect(ran).toEqual([])
  })

  it('leave them out for a caller inside the admin list whose session the details pipeline refuses or that cannot run it', async () => {
    for (const outcome of [401, 403, new Error('unknown pipeline "probeDetails"')]) {
      fakes.access = adminAccess(outcome)
      fakes.health = DEGRADED
      expect(
        await (
          await handlerOf(() => import('./ready.get'))
        )(probeEvent('10.1.2.3', { cookie: 'session=1' })),
      ).toEqual({ ready: false, code: 'degraded' })
      fakes.health = LOCK_LOST
      expect(
        await (
          await handlerOf(() => import('./health.get'))
        )(probeEvent('10.1.2.3', { cookie: 'session=1' })),
      ).toEqual({ ok: false })
    }
  })

  it('run no pipeline for a request without a cookie or an authorization header, also with an empty admin list', async () => {
    const ran: string[] = []
    fakes.access = { ...adminAccess(200, ran), admin: null }
    fakes.health = DEGRADED
    expect(await (await handlerOf(() => import('./ready.get')))(probeEvent('203.0.113.9'))).toEqual({
      ready: false,
      code: 'degraded',
    })
    expect(ran).toEqual([])
    expect(
      await (
        await handlerOf(() => import('./ready.get'))
      )(probeEvent('203.0.113.9', { authorization: 'Bearer token' })),
    ).toEqual({ ready: false, state: 'degraded', error: 'persistence/sqlite: rollback failed', code: 'degraded' })
    expect(ran).toEqual(['probeDetails'])
  })

  it('give them to a caller inside the admin list whose session passes the details pipeline', async () => {
    const ran: string[] = []
    fakes.access = adminAccess(200, ran)
    fakes.health = DEGRADED
    expect(
      await (
        await handlerOf(() => import('./ready.get'))
      )(probeEvent('10.1.2.3', { cookie: 'session=1' })),
    ).toEqual({ ready: false, state: 'degraded', error: 'persistence/sqlite: rollback failed', code: 'degraded' })
    fakes.health = LOCK_LOST
    expect(
      await (
        await handlerOf(() => import('./health.get'))
      )(probeEvent('10.1.2.3', { cookie: 'session=1' })),
    ).toEqual({ ok: false, error: `persistence/sqlite: ${LOCK_REASON}`, uptimeSeconds: 5 })
    expect(ran).toEqual(['probeDetails', 'probeDetails'])
  })

  it('answer a booting or failed instance with ready and code alone with probeDetails admin, without asking for a session', async () => {
    const ran: string[] = []
    fakes.access = { ...adminAccess(200, ran), kestrel: () => Promise.resolve(undefined) }
    fakes.status = {
      state: 'failed',
      error: 'persistence/sqlite: /srv/app/data/kestrel.db is in use by another process',
    }
    expect(await (await handlerOf(() => import('./ready.get')))(probeEvent('10.1.2.3'))).toEqual({
      ready: false,
      code: 'failed',
    })
    fakes.status = { state: 'booting' }
    expect(await (await handlerOf(() => import('./ready.get')))(probeEvent('10.1.2.3'))).toEqual({
      ready: false,
      code: 'booting',
    })
    expect(ran).toEqual([])
  })
})
