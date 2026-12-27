import { rmSync } from 'node:fs'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createApp, createEvent, createRouter, eventHandler, toNodeListener } from 'h3'
import { clientIpResolver, type ClientAddress, type Kestrel, type Route } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import {
  answeredWithoutClientHeader,
  clientIpOptions,
  guardAccess,
  parseAllowlist,
  probeBody,
  type AccessRules,
  type ClientAddressPolicy,
} from './utils/ip-allowlist'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const ROUTES: Route[] = [
  { method: 'GET', segments: ['users'], pipeline: 'listUsers' },
  { method: 'GET', segments: ['me'], pipeline: 'me' },
  { method: 'GET', segments: ['pages'], pipeline: 'listPages' },
  { method: 'GET', segments: ['admin', 'pages'], pipeline: 'listAdminPages' },
  { method: 'GET', segments: ['media'], pipeline: 'listMedia' },
  { method: 'GET', segments: ['media', 'folders'], pipeline: 'listMediaFolders' },
  { method: 'GET', segments: ['media', 'trash'], pipeline: 'listMediaTrash' },
  { method: 'GET', segments: ['media', ':id'], pipeline: 'getMedia' },
]

const runner: Pick<Kestrel, 'run' | 'triggers'> = {
  run: (pipeline) => Promise.resolve({ runId: 'run-1', status: 200, result: { pipeline } }),
  triggers: { http: ROUTES, events: [], crons: [] },
}

interface Access {
  admin?: string
  site?: string
  policy?: Partial<ClientAddressPolicy>
  probes?: AccessRules['probes']
  anonymousMediaList?: boolean
  strip?: string
  echoProbe?: boolean
}

const warned: Array<string | undefined> = []
const warnedClients: Array<ClientAddress | undefined> = []

function rules({ admin, site, policy, probes, anonymousMediaList, strip }: Access): AccessRules {
  const full: ClientAddressPolicy = {
    trustProxy: false,
    proxyHops: 1,
    trustedHeader: '',
    trustedProxies: [],
    ...policy,
  }
  return {
    admin: parseAllowlist(admin),
    site: parseAllowlist(site),
    policy: full,
    ...(probes === undefined ? {} : { probes }),
    ...(anonymousMediaList === undefined ? {} : { anonymousMediaList }),
    ...(strip === undefined ? {} : { stripSiteCredentials: strip }),
    resolve: clientIpResolver(clientIpOptions(full)),
    warnForwarding: (peer, client) => {
      warned.push(peer)
      warnedClients.push(client)
    },
  }
}

function nitroLikeApp(access: AccessRules, echoProbe = false): Server {
  const app = createApp()
  app.use(eventHandler((event) => guardAccess(event, access)))
  const router = createRouter({ preemptive: true })
  router.get(
    '/api/ready',
    eventHandler((event) => probeBody(event, { uptimeSeconds: 1, ready: true }, 'ready')),
  )
  router.get(
    '/api/health',
    eventHandler((event) => ({
      minimal: answeredWithoutClientHeader(event),
      ...(echoProbe
        ? { authorization: event.node.req.headers.authorization ?? null, cookie: event.node.req.headers.cookie ?? null }
        : {}),
    })),
  )
  router.get(
    '/echo',
    eventHandler((event) => ({
      node: {
        authorization: event.node.req.headers.authorization ?? null,
        cookie: event.node.req.headers.cookie ?? null,
      },
      web: { authorization: event.headers.get('authorization'), cookie: event.headers.get('cookie') },
    })),
  )
  router.get(
    '/api/admin/echo',
    eventHandler((event) => ({
      authorization: event.node.req.headers.authorization ?? null,
      cookie: event.node.req.headers.cookie ?? null,
    })),
  )
  router.use('/api/**', eventHandler(createKestrelHandler(runner, { mountPath: '/api' })))
  router.use(
    '/**',
    eventHandler(() => 'page'),
  )
  app.use(router)
  return createServer(toNodeListener(app))
}

let server: Server | undefined
let socketDir: string | undefined

async function closeServer(): Promise<void> {
  const open = server
  server = undefined
  if (open !== undefined)
    await new Promise<void>((resolve) => {
      open.closeAllConnections()
      open.close(() => resolve())
    })
}

afterEach(async () => {
  await closeServer()
  if (socketDir !== undefined) rmSync(socketDir, { recursive: true, force: true })
  socketDir = undefined
})

type Target = { port: number } | { socketPath: string }

async function listenTcp(access: Access): Promise<Target> {
  server = nitroLikeApp(rules(access), access.echoProbe === true)
  const open = server
  await new Promise<void>((resolve) => open.listen(0, '127.0.0.1', resolve))
  return { port: boundaryCast<AddressInfo>(open.address(), 'host').port }
}

async function listenUnix(access: Access): Promise<Target> {
  socketDir = tempDir('kestrel-web-access-')
  const socketPath = join(socketDir, 'nitro.sock')
  server = nitroLikeApp(rules(access), access.echoProbe === true)
  const open = server
  await new Promise<void>((resolve) => open.listen(socketPath, resolve))
  return { socketPath }
}

function send(
  target: Target,
  path: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const where = 'port' in target ? { host: '127.0.0.1', port: target.port } : { socketPath: target.socketPath }
    const req = request({ ...where, path, headers }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        body += chunk
      })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
    })
    req.on('error', reject)
    req.end()
  })
}

async function get(target: Target, path: string, headers: Record<string, string> = {}): Promise<number> {
  return (await send(target, path, headers)).status
}

describe('admin allowlist with the API adapter behind it', () => {
  it('classifies the path the adapter routes, so dot segments cannot leave the admin scope', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8' })
    expect(await get(target, '/api/pages')).toBe(200)
    expect(await get(target, '/api/users')).toBe(403)
    for (const path of [
      '/api/x/../users',
      '/api/pages/%2e%2e/users',
      '/api/pages/.%2e/me',
      '/api/./admin/pages',
      '/api/x/../admin/pages',
    ]) {
      expect(await get(target, path), path).toBe(403)
    }
  })

  it('lets the adapter refuse dot segments inside the allowlist', async () => {
    const target = await listenTcp({ admin: '127.0.0.1' })
    expect(await get(target, '/api/users')).toBe(200)
    for (const path of ['/api/x/../users', '/api/pages/%2e%2e/users', '/api/./admin/pages'])
      expect(await get(target, path), path).toBe(400)
  })
})

describe('media reads behind the admin allowlist', () => {
  it('refuses the library, folders and trash from outside the admin list and answers a list by ids and one item', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8' })
    for (const path of [
      '/api/media',
      '/api/media/',
      '/api/media?limit=5',
      '/api/media?ids=',
      '/api/media/folders',
      '/api/media/trash',
    ]) {
      expect(await get(target, path), path).toBe(403)
    }
    for (const path of ['/api/media?ids=a', '/api/media/?ids=a,b', '/api/media/abc', '/api/pages']) {
      expect(await get(target, path), path).toBe(200)
    }
  })

  it('answers all of them from inside the admin list', async () => {
    const target = await listenTcp({ admin: '127.0.0.1' })
    for (const path of ['/api/media', '/api/media?ids=a', '/api/media/folders', '/api/media/trash'])
      expect(await get(target, path), path).toBe(200)
  })

  it('answers the library to every address in the site list when anonymous listing is on, and still refuses folders and trash', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8', anonymousMediaList: true })
    expect(await get(target, '/api/media')).toBe(200)
    expect(await get(target, '/api/media/folders')).toBe(403)
    expect(await get(target, '/api/media/trash')).toBe(403)
  })
})

describe('client address for the allowlists', () => {
  it('ignores a forwarding header from a peer outside trustedProxies', async () => {
    const outside = await listenTcp({
      admin: '10.0.0.0/8',
      policy: { trustedHeader: 'x-real-ip', trustedProxies: ['192.0.2.1'] },
    })
    expect(await get(outside, '/api/users', { 'x-real-ip': '10.9.9.9' })).toBe(403)
    await closeServer()
    const chain = await listenTcp({ admin: '10.0.0.0/8', policy: { trustProxy: true, trustedProxies: ['192.0.2.1'] } })
    expect(await get(chain, '/api/users', { 'x-forwarded-for': '10.9.9.9' })).toBe(403)
  })

  it('reads the forwarding header of a trusted proxy, loopback by default', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8', policy: { trustedHeader: 'x-real-ip' } })
    expect(await get(target, '/api/users', { 'x-real-ip': '10.9.9.9' })).toBe(200)
    expect(await get(target, '/api/users', { 'x-real-ip': '203.0.113.9' })).toBe(403)
  })

  it("refuses a trusted proxy's request without the trusted header, even with no allowlist set", async () => {
    const target = await listenTcp({ policy: { trustedHeader: 'x-real-ip' } })
    expect(await get(target, '/')).toBe(403)
    expect(await get(target, '/api/pages')).toBe(403)
    expect(await get(target, '/', { 'x-real-ip': '203.0.113.9' })).toBe(200)
  })
})

describe('health and readiness probes', () => {
  it("answer a trusted proxy's probe without the trusted header, with the minimal body", async () => {
    const target = await listenTcp({ policy: { trustedHeader: 'x-real-ip' } })
    expect(await send(target, '/api/ready')).toEqual({ status: 200, body: '{"ready":true}' })
    expect(await send(target, '/api/health')).toEqual({ status: 200, body: '{"minimal":true}' })
    expect(await send(target, '/api/ready', { 'x-real-ip': '203.0.113.9' })).toEqual({
      status: 200,
      body: '{"uptimeSeconds":1,"ready":true}',
    })
    expect(await get(target, '/api/pages')).toBe(403)
    expect(await get(target, '/api/x/../ready')).toBe(403)
  })

  it('judge such a probe by its peer address against the site list', async () => {
    const inside = await listenTcp({ site: '127.0.0.1', admin: '10.0.0.0/8', policy: { trustedHeader: 'x-real-ip' } })
    expect(await get(inside, '/api/ready')).toBe(200)
    expect(await get(inside, '/')).toBe(403)
    await closeServer()
    const outside = await listenTcp({ site: '10.0.0.0/8', policy: { trustedHeader: 'x-real-ip' } })
    expect(await get(outside, '/api/ready')).toBe(403)
  })
})

describe('health and readiness probes under trustProxy', () => {
  it("answer a trusted proxy's probe without X-Forwarded-For in full while no site list is set", async () => {
    const target = await listenTcp({ policy: { trustProxy: true } })
    expect(await send(target, '/api/ready')).toEqual({ status: 200, body: '{"uptimeSeconds":1,"ready":true}' })
    expect(await send(target, '/api/health')).toEqual({ status: 200, body: '{"minimal":false}' })
  })

  it('judge such a probe by its peer address against the site list and answer it with the minimal body', async () => {
    const inside = await listenTcp({ site: '127.0.0.1', admin: '10.0.0.0/8', policy: { trustProxy: true } })
    expect(await send(inside, '/api/ready')).toEqual({ status: 200, body: '{"ready":true}' })
    expect(await send(inside, '/api/health')).toEqual({ status: 200, body: '{"minimal":true}' })
    expect(await get(inside, '/')).toBe(403)
    expect(await get(inside, '/api/pages')).toBe(403)
    expect(await get(inside, '/api/x/../ready')).toBe(403)
    expect(await get(inside, '/api/ready', { 'x-forwarded-for': '203.0.113.9' })).toBe(403)
    await closeServer()
    const outside = await listenTcp({ site: '10.0.0.0/8', policy: { trustProxy: true } })
    expect(await get(outside, '/api/ready')).toBe(403)
  })

  it('refuse a probe whose X-Forwarded-For is shorter than proxyHops', async () => {
    const target = await listenTcp({ site: '127.0.0.1', policy: { trustProxy: true, proxyHops: 2 } })
    expect(await get(target, '/api/ready', { 'x-forwarded-for': '127.0.0.1' })).toBe(403)
  })

  it('refuse such a probe over a Unix socket while a site list is set', async () => {
    const target = await listenUnix({ site: '127.0.0.1', policy: { trustProxy: true } })
    expect(await get(target, '/api/ready')).toBe(403)
    expect(await get(target, '/api/health')).toBe(403)
  })
})

describe('probes from outside the site list', () => {
  it('are refused by default and with probes listed', async () => {
    for (const probes of [undefined, 'listed'] as const) {
      const target = await listenTcp({ site: '10.0.0.0/8', ...(probes === undefined ? {} : { probes }) })
      expect(await get(target, '/api/ready'), probes).toBe(403)
      expect(await get(target, '/api/health'), probes).toBe(403)
      await closeServer()
    }
  })

  it('get the minimal body with probes minimal, while every other route stays refused', async () => {
    let target = await listenTcp({ site: '10.0.0.0/8', probes: 'minimal' })
    expect(await send(target, '/api/ready')).toEqual({ status: 200, body: '{"ready":true}' })
    expect(await send(target, '/api/health')).toEqual({ status: 200, body: '{"minimal":true}' })
    expect(await get(target, '/')).toBe(403)
    expect(await get(target, '/api/pages')).toBe(403)
    expect(await get(target, '/api/x/../ready')).toBe(403)
    await closeServer()
    target = await listenTcp({ site: '10.0.0.0/8', probes: 'minimal', policy: { trustedHeader: 'x-real-ip' } })
    expect(await send(target, '/api/ready')).toEqual({ status: 200, body: '{"ready":true}' })
    expect(await send(target, '/api/ready', { 'x-real-ip': '203.0.113.9' })).toEqual({
      status: 200,
      body: '{"ready":true}',
    })
    expect(await send(target, '/api/ready', { 'x-real-ip': '10.1.2.3' })).toEqual({
      status: 200,
      body: '{"uptimeSeconds":1,"ready":true}',
    })
  })
})

describe('ignored forwarding headers', () => {
  it('are reported with the peer that sent them', async () => {
    warned.length = 0
    warnedClients.length = 0
    const target = await listenTcp({ policy: { trustedHeader: 'x-real-ip', trustedProxies: ['192.0.2.1'] } })
    expect(await get(target, '/')).toBe(200)
    expect(warned).toEqual([])
    expect(await get(target, '/', { 'x-real-ip': '10.9.9.9' })).toBe(200)
    expect(warned).toEqual(['127.0.0.1'])
    expect(warnedClients).toEqual([expect.objectContaining({ forwardingIgnored: true })])
  })

  it('are reported when neither trustProxy nor trustedHeader is set and the request carries X-Forwarded-For', async () => {
    warned.length = 0
    warnedClients.length = 0
    const target = await listenTcp({})
    expect(await get(target, '/')).toBe(200)
    expect(warned).toEqual([])
    expect(await get(target, '/', { 'x-forwarded-for': '10.9.9.9' })).toBe(200)
    expect(warned).toEqual(['127.0.0.1'])
    expect(warnedClients).toEqual([expect.objectContaining({ forwardingUnconfigured: true })])
    expect(warnedClients[0]?.forwardingIgnored).toBeUndefined()
  })
})

describe('allowlists on a Unix socket', () => {
  it('refuses every request when no header names the client', async () => {
    const target = await listenUnix({ admin: '10.0.0.0/8', site: '10.0.0.0/8' })
    for (const path of ['/', '/admin', '/api/users', '/api/pages']) expect(await get(target, path), path).toBe(403)
  })

  it('admits by the trusted header the local proxy sets', async () => {
    const target = await listenUnix({ admin: '10.0.0.0/8', site: '10.0.0.0/8', policy: { trustedHeader: 'x-real-ip' } })
    expect(await get(target, '/', { 'x-real-ip': '10.1.2.3' })).toBe(200)
    expect(await get(target, '/api/users', { 'x-real-ip': '10.1.2.3' })).toBe(200)
    expect(await get(target, '/api/users', { 'x-real-ip': '203.0.113.9' })).toBe(403)
    expect(await get(target, '/')).toBe(403)
  })

  it('admits by X-Forwarded-For with trustProxy', async () => {
    const target = await listenUnix({ site: '10.0.0.0/8', policy: { trustProxy: true } })
    expect(await get(target, '/', { 'x-forwarded-for': '203.0.113.9, 10.1.2.3' })).toBe(200)
    expect(await get(target, '/', { 'x-forwarded-for': '10.1.2.3, 203.0.113.9' })).toBe(403)
  })
})

describe('in-process requests', () => {
  it('pass whatever the lists and the proxy policy say', () => {
    const access = rules({ admin: '10.0.0.0/8', site: '10.0.0.0/8', policy: { trustedHeader: 'x-real-ip' } })
    const req = { url: '/api/users', method: 'GET', headers: {}, socket: { __unenv__: {}, remoteAddress: '' } }
    const event = createEvent(
      boundaryCast<Parameters<typeof createEvent>[0]>(req, 'host'),
      boundaryCast<Parameters<typeof createEvent>[1]>({}, 'host'),
    )
    expect(() => guardAccess(event, access)).not.toThrow()
  })
})

const SESSION = '__Host-kestrel_token'
const CREDENTIALS = { authorization: 'Bearer token-1', cookie: `theme=dark; ${SESSION}=token-2; consent=yes` }

interface Echoed {
  node: { authorization: string | null; cookie: string | null }
}

async function echoed(target: Target, headers: Record<string, string>): Promise<Echoed> {
  return boundaryCast<Echoed>(JSON.parse((await send(target, '/echo', headers)).body), 'json')
}

describe('credentials of site requests from outside the admin list', () => {
  it('reach the handler without Authorization and the session cookie, keeping the other cookies', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8', strip: SESSION })
    const answer = await send(target, '/echo', CREDENTIALS)
    expect(answer.status).toBe(200)
    expect(JSON.parse(answer.body)).toEqual({
      node: { authorization: null, cookie: 'theme=dark; consent=yes' },
      web: { authorization: null, cookie: 'theme=dark; consent=yes' },
    })
  })

  it('drop the cookie header when the session cookie was its only pair', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8', strip: SESSION })
    expect(JSON.parse((await send(target, '/echo', { cookie: `${SESSION}=token-2` })).body)).toMatchObject({
      node: { cookie: null },
      web: { cookie: null },
    })
  })

  it('keep both from inside the admin list, with an empty admin list and without the setting', async () => {
    const kept = { authorization: 'Bearer token-1', cookie: CREDENTIALS.cookie }
    for (const access of [{ admin: '127.0.0.1', strip: SESSION }, { strip: SESSION }, { admin: '10.0.0.0/8' }]) {
      const target = await listenTcp(access)
      expect(JSON.parse((await send(target, '/echo', CREDENTIALS)).body), JSON.stringify(access)).toEqual({
        node: kept,
        web: kept,
      })
      await closeServer()
    }
  })

  it('leave a request of the admin scope alone', async () => {
    const target = await listenTcp({ admin: '127.0.0.1', site: '127.0.0.1', strip: SESSION })
    expect(JSON.parse((await send(target, '/api/admin/echo', CREDENTIALS)).body)).toEqual({
      authorization: 'Bearer token-1',
      cookie: CREDENTIALS.cookie,
    })
  })

  it('follow the client address a trusted proxy forwards in X-Forwarded-For', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8', strip: SESSION, policy: { trustProxy: true } })
    const inside = await echoed(target, { ...CREDENTIALS, 'x-forwarded-for': '10.1.2.3' })
    expect(inside.node).toEqual({ authorization: 'Bearer token-1', cookie: CREDENTIALS.cookie })
    const outside = await echoed(target, { ...CREDENTIALS, 'x-forwarded-for': '203.0.113.9' })
    expect(outside.node).toEqual({ authorization: null, cookie: 'theme=dark; consent=yes' })
  })

  it('follow the client address of a trusted header', async () => {
    const target = await listenTcp({ admin: '10.0.0.0/8', strip: SESSION, policy: { trustedHeader: 'x-real-ip' } })
    expect((await echoed(target, { ...CREDENTIALS, 'x-real-ip': '10.9.9.9' })).node.authorization).toBe(
      'Bearer token-1',
    )
    expect((await echoed(target, { ...CREDENTIALS, 'x-real-ip': '203.0.113.9' })).node.authorization).toBeNull()
  })

  it('judge a probe admitted by its peer address against the admin list by that peer', async () => {
    const outside = await listenTcp({
      admin: '10.0.0.0/8',
      strip: SESSION,
      policy: { trustedHeader: 'x-real-ip' },
      echoProbe: true,
    })
    expect(JSON.parse((await send(outside, '/api/health', CREDENTIALS)).body)).toEqual({
      minimal: true,
      authorization: null,
      cookie: 'theme=dark; consent=yes',
    })
    await closeServer()
    const inside = await listenTcp({
      admin: '127.0.0.1',
      strip: SESSION,
      policy: { trustedHeader: 'x-real-ip' },
      echoProbe: true,
    })
    expect(JSON.parse((await send(inside, '/api/health', CREDENTIALS)).body)).toEqual({
      minimal: true,
      authorization: 'Bearer token-1',
      cookie: CREDENTIALS.cookie,
    })
  })

  it('leave an in-process request alone', () => {
    const access = rules({ admin: '10.0.0.0/8', strip: SESSION })
    const req = {
      url: '/echo',
      method: 'GET',
      headers: { ...CREDENTIALS },
      socket: { __unenv__: {}, remoteAddress: '' },
    }
    const event = createEvent(
      boundaryCast<Parameters<typeof createEvent>[0]>(req, 'host'),
      boundaryCast<Parameters<typeof createEvent>[1]>({}, 'host'),
    )
    guardAccess(event, access)
    expect(event.node.req.headers).toEqual(CREDENTIALS)
  })
})
