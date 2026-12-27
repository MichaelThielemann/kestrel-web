import { createHash } from 'node:crypto'
import { rmSync } from 'node:fs'
import { createServer, request, type ClientRequest } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { fileURLToPath } from 'node:url'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { kestrelHandlers } from './utils/kestrel-handlers'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const KiB = 1024
const MAX_BODY_BYTES = 512 * KiB
const LIMITS = {
  maxJsonBodyBytes: 16 * KiB,
  maxBufferedBodyBytes: MAX_BODY_BYTES + 4 * 16 * KiB,
  jsonBodyReadTimeoutMs: 1500,
}
const FILE = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(200 * KiB, 'kestrel '), Buffer.from('\n%%EOF')])

describe('an upload refused because the bodies of other requests take up the room', () => {
  let appRoot: string
  let preset: BootedPreset
  let base: string
  let headers: Record<string, string>
  let lines: Record<string, unknown>[]
  let sockets: Socket[]
  const cleanups: (() => Promise<void> | void)[] = []

  beforeEach(async () => {
    appRoot = tempDir('kestrel-web-body-budget-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    lines = []
    sockets = []
    preset = await bootPlaygroundPreset(appRoot, undefined, {
      features: ['eventsQueue', 'transfer'],
      logger: silentLogger,
    })
    headers = await preset.login('admin', ADMIN_PASSWORD)
    const record = (message: string, data?: Record<string, unknown>) => {
      if (message === 'http' && data) lines.push(data)
    }
    const { kestrelHandler } = kestrelHandlers(Promise.resolve(preset.kestrel), {
      logger: { ...silentLogger, info: record, warn: record, error: record },
      policy: () => ({ trustProxy: false, proxyHops: 1, trustedHeader: '', trustedProxies: [] }),
      inlineTypes: () => [],
      maxBodyBytes: () => MAX_BODY_BYTES,
      bodyLimits: () => LIMITS,
      onBootFailure: (err) => {
        throw err
      },
      status: () => ({ state: 'ready' }),
    })
    const app = createApp()
    app.use(defineEventHandler(async (event): Promise<unknown> => (await kestrelHandler)(event)))
    const server = createServer(toNodeListener(app))
    server.on('connection', (socket) => sockets.push(socket))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${boundaryCast<AddressInfo>(server.address(), 'host').port}`
    cleanups.push(
      () =>
        new Promise((done) => {
          server.closeAllConnections()
          server.close(() => done())
        }),
    )
  })

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
    await preset.kestrel.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  function form(fields: Record<string, string>, data: Buffer): FormData {
    const body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.append(name, value)
    body.append('file', new File([new Uint8Array(data)], 'notes.pdf', { type: 'application/pdf' }))
    return body
  }

  const post = (path: string, body: FormData, as: Record<string, string> = headers) =>
    fetch(`${base}/api${path}`, { method: 'POST', headers: as, body })

  async function occupy(): Promise<ClientRequest> {
    const stalled = request(`${base}/api/media`, {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data; boundary=held' },
    })
    stalled.on('error', () => undefined)
    stalled.write(Buffer.alloc(400 * KiB, 'x'))
    await vi.waitFor(() => expect(sockets.some((socket) => socket.bytesRead > 400 * KiB)).toBe(true), {
      timeout: 10_000,
      interval: 20,
    })
    await vi.waitFor(async () => expect((await post('/media', form({}, FILE), {})).status).toBe(503), {
      timeout: 10_000,
      interval: 50,
    })
    return stalled
  }

  async function leave(stalled: ClientRequest): Promise<void> {
    stalled.destroy()
    await vi.waitFor(async () => expect((await post('/media', form({}, FILE), {})).status).toBe(401), {
      timeout: 10_000,
      interval: 50,
    })
  }

  const storedFiles = async () =>
    boundaryCast<{ total: number }>((await preset.call('listMedia', 'GET /media', { headers })).result, 'host').total

  it('answers 503 with the wait and a reason of its own, and still takes a request without a file', async () => {
    await occupy()

    const refused = await post('/media', form({ provenance: JSON.stringify({ origin: 'human' }) }, FILE))
    expect(refused.status).toBe(503)
    expect(refused.headers.get('retry-after')).toBe('5')
    expect(await refused.json()).toMatchObject({
      code: 'TRANSIENT',
      retryable: true,
      details: { reason: 'body-budget', pot: 'files', retryAfterSeconds: 5 },
    })
    expect(lines.at(-1)).toMatchObject({
      status: 503,
      reason: 'body-budget',
      pot: 'files',
      bufferLimitBytes: MAX_BODY_BYTES,
    })
    expect(lines.at(-1)?.hint).toContain('maxBufferedBodyBytes')
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: ADMIN_PASSWORD }),
    })
    expect(login.status).toBe(200)
  }, 60_000)

  it('stores nothing of a refused media file, so sending it again leaves one file', async () => {
    const stalled = await occupy()
    const send = () => post('/media', form({ provenance: JSON.stringify({ origin: 'human' }) }, FILE))

    expect((await send()).status).toBe(503)
    expect((await send()).status).toBe(503)
    expect(await storedFiles()).toBe(0)

    await leave(stalled)
    expect((await send()).status).toBe(200)
    expect(await storedFiles()).toBe(1)
  }, 60_000)

  it('stores nothing of a refused import part, so sending it again leaves one part and a complete file', async () => {
    const created = await preset.call('createTransferUpload', 'POST /admin/transfer/uploads', {
      headers,
      body: { size: FILE.length, sha256: createHash('sha256').update(FILE).digest('hex') },
    })
    const id = boundaryCast<{ id: string }>(created.result, 'host').id
    const stored = async () =>
      (await preset.call('readTransferJob', 'GET /admin/transfer/jobs/:id', { headers, params: { id } })).result
    const stalled = await occupy()
    const send = () => post(`/admin/transfer/uploads/${id}/parts`, form({ part: '0' }, FILE))

    expect((await send()).status).toBe(503)
    expect((await send()).status).toBe(503)
    expect(await stored()).toMatchObject({ phase: 'uploading', received: 0, parts: 0 })

    await leave(stalled)
    expect((await send()).status).toBe(200)
    expect(await stored()).toMatchObject({ received: FILE.length, parts: 1 })
  }, 60_000)

  it('answers 408 to stalled JSON bodies at their deadline and signs in again, while a stalled upload stays', async () => {
    await occupy()
    const answers: number[] = []
    for (let i = 0; i < 4; i++) {
      const stalled = request(
        `${base}/api/login`,
        { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 16 * KiB } },
        (answer) => {
          answers.push(answer.statusCode ?? 0)
          answer.resume()
        },
      )
      stalled.on('error', () => undefined)
      stalled.write(Buffer.alloc(16 * KiB - 1, ' '))
    }
    const login = () =>
      fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: ADMIN_PASSWORD }),
      })
    await vi.waitFor(
      async () => {
        const refused = await login()
        expect(refused.status).toBe(503)
        expect(await refused.json()).toMatchObject({ details: { reason: 'body-budget', pot: 'json' } })
      },
      { timeout: 1400, interval: 20 },
    )

    await vi.waitFor(() => expect(answers).toEqual([408, 408, 408, 408]), { timeout: 10_000, interval: 50 })
    expect(lines.filter((line) => line.status === 408).map((line) => line.reason)).toEqual(
      Array.from({ length: 4 }, () => 'body not received: request timeout'),
    )
    expect((await login()).status).toBe(200)
    expect((await post('/media', form({}, FILE), {})).status).toBe(503)
  }, 60_000)
})
