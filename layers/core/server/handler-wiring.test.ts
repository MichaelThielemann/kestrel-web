import { rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import type { EventHandler } from 'h3'
import { boot, defineConfig, silentLogger, type Logger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import { kestrelHandlers, type KestrelHandlers } from './utils/kestrel-handlers'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

let appRoot: string | undefined
let close: (() => Promise<void>) | undefined

afterEach(async () => {
  await close?.()
  close = undefined
})

afterAll(() => {
  if (appRoot !== undefined) rmSync(appRoot, { recursive: true, force: true })
})

async function serve(handler: EventHandler): Promise<string> {
  const app = createApp()
  app.use(handler)
  const server = createServer(toNodeListener(app))
  await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise))
  close = () =>
    new Promise((resolvePromise) => {
      server.closeAllConnections()
      server.close(() => resolvePromise())
    })
  return `http://127.0.0.1:${boundaryCast<AddressInfo>(server.address(), 'host').port}`
}

async function bootMediaKestrel() {
  appRoot = tempDir('kestrel-web-handler-wiring-')
  const collections = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } }
  const modules = presetModuleConfig({
    dataDir: appRoot,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(appRoot, 'blobs') } },
    model: { types: collections },
    features: [],
    roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
  })
  const preset = definePreset({ modules, features: [], collections })
  const config = defineConfig({ modules, triggers: preset.triggers, http: null })
  const bootedModules = presetModules(config.modules)
  const kestrel = await boot({
    config: { ...config, http: null },
    modules: bootedModules,
    pipelines: preset.pipelines,
    logger: silentLogger,
  })
  await kestrel.start()
  return kestrel
}

const OPEN_POLICY = { trustProxy: false, proxyHops: 1, trustedHeader: '', trustedProxies: [] }

const CLIENT_HEADER_POLICY = { ...OPEN_POLICY, trustedHeader: 'x-real-ip' }

function wiring(onBootFailure: (err: unknown) => void = () => {}, logger: Logger = silentLogger, policy = OPEN_POLICY) {
  return {
    logger,
    policy: () => policy,
    inlineTypes: () => [],
    maxBodyBytes: () => undefined,
    onBootFailure,
    status: () => ({ state: 'failed' as const, error: 'kestrel-media-default: boom' }),
  }
}

const INDEX_FILES = new Set(['/sitemap.xml', '/robots.txt', '/llms.txt', '/llms-full.txt'])

function routed(handlers: KestrelHandlers): EventHandler {
  return defineEventHandler(async (event) => {
    const handler = event.path.startsWith('/api/')
      ? await handlers.kestrelHandler
      : INDEX_FILES.has(event.path.split('?')[0] ?? '')
        ? await handlers.indexFileHandler
        : await handlers.publicMediaHandler
    const response: unknown = await handler(event)
    return response
  })
}

describe("the Nitro plugin's handlers (kestrelHandlers)", () => {
  it('serves an uploaded file at its path on the site root, 404s every other media route there, and keeps the API under /api', async () => {
    const kestrel = await bootMediaKestrel()
    try {
      const login = await kestrel.run('login', {
        trigger: { kind: 'http', name: 'POST /login' },
        body: { username: 'admin', password: 'change-me' },
      })
      if (login.result === undefined || typeof login.result !== 'object' || !('token' in login.result))
        throw new Error('expected a login token')
      const token = String(login.result.token)

      const upload = await kestrel.run('uploadMedia', {
        trigger: { kind: 'http', name: 'POST /media' },
        headers: { authorization: `Bearer ${token}` },
        files: [{ field: 'file', filename: 'a.png', contentType: 'image/png', data: new Uint8Array([1, 2, 3, 4]) }],
      })
      if (
        upload.result === undefined ||
        typeof upload.result !== 'object' ||
        !('path' in upload.result) ||
        !('id' in upload.result)
      ) {
        throw new Error('expected the upload to produce an id and a path')
      }
      const path = String(upload.result.path)
      const id = String(upload.result.id)

      const base = await serve(routed(kestrelHandlers(Promise.resolve(kestrel), wiring())))

      expect((await fetch(`${base}${path}`)).status).toBe(200)
      expect((await fetch(`${base}/media/${id}`)).status).toBe(404)
      expect((await fetch(`${base}/media/folders`)).status).toBe(404)
      expect((await fetch(`${base}/media`)).status).toBe(404)
      expect((await fetch(`${base}/media/${id}/file`)).status).toBe(404)

      const apiItem = await fetch(`${base}/api/media/${id}`)
      expect(apiItem.status).toBe(200)
      expect(await apiItem.json()).toMatchObject({ id, path })
    } finally {
      await kestrel.stop()
    }
  })

  it('answers HEAD on the public file and on the API download with the headers of the GET and no body, and 404s an unknown file', async () => {
    const kestrel = await bootMediaKestrel()
    try {
      const login = await kestrel.run('login', {
        trigger: { kind: 'http', name: 'POST /login' },
        body: { username: 'admin', password: 'change-me' },
      })
      if (login.result === undefined || typeof login.result !== 'object' || !('token' in login.result))
        throw new Error('expected a login token')
      const authorization = `Bearer ${String(login.result.token)}`
      const upload = await kestrel.run('uploadMedia', {
        trigger: { kind: 'http', name: 'POST /media' },
        headers: { authorization },
        files: [{ field: 'file', filename: 'a.png', contentType: 'image/png', data: new Uint8Array([1, 2, 3, 4]) }],
      })
      if (
        upload.result === undefined ||
        typeof upload.result !== 'object' ||
        !('path' in upload.result) ||
        !('id' in upload.result)
      ) {
        throw new Error('expected the upload to produce an id and a path')
      }
      const path = String(upload.result.path)
      const id = String(upload.result.id)
      const base = await serve(routed(kestrelHandlers(Promise.resolve(kestrel), wiring())))

      for (const [url, headers] of [
        [`${base}${path}`, {}],
        [`${base}/api/media/${id}/file`, { authorization }],
      ] as const) {
        const get = await fetch(url, { headers })
        expect(get.status).toBe(200)
        await get.arrayBuffer()
        const head = await fetch(url, { method: 'HEAD', headers })
        expect(head.status).toBe(200)
        expect(await head.text()).toBe('')
        for (const name of ['content-type', 'content-length', 'cache-control'])
          expect(head.headers.get(name)).toBe(get.headers.get(name))
        expect(head.headers.get('content-length')).toBe('4')
      }

      expect((await fetch(`${base}/media/unknown/a.png`, { method: 'HEAD' })).status).toBe(404)
      expect((await fetch(`${base}/media/${id}`, { method: 'HEAD' })).status).toBe(404)
      expect((await fetch(`${base}/api/nothing-here`, { method: 'HEAD' })).status).toBe(404)
    } finally {
      await kestrel.stop()
    }
  })

  it('writes one http line per request on the API and the public media handler, carrying the request id and the reason of a refusal', async () => {
    const kestrel = await bootMediaKestrel()
    const lines: Record<string, unknown>[] = []
    const logger: Logger = {
      ...silentLogger,
      info: (message, data) => {
        if (message === 'http' && data) lines.push(data)
      },
    }
    try {
      const base = await serve(
        routed(
          kestrelHandlers(
            Promise.resolve(kestrel),
            wiring(() => {}, logger),
          ),
        ),
      )

      const listed = await fetch(`${base}/api/media?token=query-secret`, {
        headers: { 'x-request-id': 'list-1a2b3c', cookie: 'kestrel_session=cookie-secret' },
      })
      expect(listed.headers.get('x-request-id')).toBe('list-1a2b3c')
      const missing = await fetch(`${base}/api/nothing-here`, { headers: { 'x-request-id': 'miss-4d5e6f' } })
      expect(missing.status).toBe(404)
      const file = await fetch(`${base}/media/unknown/a.png`, { headers: { 'x-request-id': 'file-7a8b9c' } })
      expect(file.status).toBe(404)

      expect(lines).toHaveLength(3)
      expect(lines[0]).toMatchObject({
        requestId: 'list-1a2b3c',
        method: 'GET',
        path: '/api/media',
        pipeline: 'listMedia',
        status: 401,
      })
      expect(lines[1]).toMatchObject({
        requestId: 'miss-4d5e6f',
        method: 'GET',
        path: '/api/nothing-here',
        status: 404,
        reason: 'no route',
      })
      expect(lines[2]).toMatchObject({
        requestId: 'file-7a8b9c',
        method: 'GET',
        path: '/media/unknown/a.png',
        pipeline: 'serveMediaFile',
        status: 404,
      })
      expect(JSON.stringify(lines)).not.toMatch(/secret/)
    } finally {
      await kestrel.stop()
    }
  })

  it('cuts the visitor address in the http lines of the public media and index file handlers and keeps it whole on the API', async () => {
    const kestrel = await bootMediaKestrel()
    const lines: Record<string, unknown>[] = []
    const logger: Logger = {
      ...silentLogger,
      info: (message, data) => {
        if (message === 'http' && data) lines.push(data)
      },
    }
    try {
      const base = await serve(
        routed(
          kestrelHandlers(
            Promise.resolve(kestrel),
            wiring(() => {}, logger, CLIENT_HEADER_POLICY),
          ),
        ),
      )
      const visitor = { 'x-real-ip': '203.0.113.77' }

      await fetch(`${base}/api/nothing-here`, { headers: visitor })
      await fetch(`${base}/media/unknown/a.png`, { headers: visitor })
      await fetch(`${base}/sitemap.xml`, { headers: visitor })
      await fetch(`${base}/robots.txt`, { headers: { 'x-real-ip': '2001:db8:1:2:3:4:5:6' } })
      await fetch(`${base}/media/unknown/a.png`, { headers: { 'x-real-ip': '::ffff:203.0.113.78' } })

      expect(lines.map((line) => [line.path, line.ip])).toEqual([
        ['/api/nothing-here', '203.0.113.77'],
        ['/media/unknown/a.png', '203.0.113.0/24'],
        ['/sitemap.xml', '203.0.113.0/24'],
        ['/robots.txt', '2001:db8:1:2::/64'],
        ['/media/unknown/a.png', '203.0.113.0/24'],
      ])
      expect(lines.every((line) => line.status !== undefined && line.method === 'GET')).toBe(true)
    } finally {
      await kestrel.stop()
    }
  })

  it('answers 503 with the boot status on every handler once boot has failed, and reports the error', async () => {
    const failures: unknown[] = []
    const boom = new Error('boom')
    const base = await serve(
      routed(
        kestrelHandlers(
          Promise.reject(boom),
          wiring((err) => failures.push(err)),
        ),
      ),
    )

    const media = await fetch(`${base}/media/anything/here`)
    expect(media.status).toBe(503)
    const api = await fetch(`${base}/api/media`)
    expect(api.status).toBe(503)
    expect(await api.json()).toMatchObject({ data: { state: 'failed', error: 'kestrel-media-default: boom' } })
    expect(failures).toEqual([boom, boom, boom])
  })

  it("refuses a JSON body above the configured limit with 413 and above Kestrel's default of 1 MiB when none is configured", async () => {
    const kestrel = await bootMediaKestrel()
    try {
      const post = (base: string, bytes: number) =>
        fetch(`${base}/api/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ username: 'a'.repeat(bytes), password: 'x' }),
        })

      const limited = await serve(
        routed(
          kestrelHandlers(Promise.resolve(kestrel), { ...wiring(), bodyLimits: () => ({ maxJsonBodyBytes: 2048 }) }),
        ),
      )
      expect((await post(limited, 100)).status).not.toBe(413)
      expect((await post(limited, 4096)).status).toBe(413)
      await close?.()

      const byDefault = await serve(routed(kestrelHandlers(Promise.resolve(kestrel), wiring())))
      expect((await post(byDefault, 2 * 1024 * 1024)).status).toBe(413)
      expect((await post(byDefault, 4096)).status).not.toBe(413)
    } finally {
      await kestrel.stop()
    }
  })
})
