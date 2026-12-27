import { rmSync } from 'node:fs'
import { createServer, Server } from 'node:net'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { consoleLogger, defineConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

const consumer = vi.hoisted(() => {
  const state: {
    config: unknown
    pipelines: unknown[]
    modules: Record<string, unknown>
    stops: MockInstance[]
    mediaPathFailure: string | undefined
    stopFailure: Error | undefined
    deliveryFailure: string | undefined
    contentTypes: Record<string, unknown>
    schemas: Record<string, unknown>
    teardowns: (() => Promise<unknown>)[]
  } = {
    config: undefined,
    pipelines: [],
    modules: {},
    stops: [],
    mediaPathFailure: undefined,
    stopFailure: undefined,
    deliveryFailure: undefined,
    contentTypes: {},
    schemas: {},
    teardowns: [],
  }
  return state
})

vi.mock('~~/kestrel.config', () => ({
  get default() {
    return consumer.config
  },
}))
vi.mock('#kestrel/field-types', () => ({ default: {} }))
vi.mock('~~/shared/collections-ui', () => ({ default: {} }))
vi.mock('~~/shared/model', () => ({
  prefixPrimary: false,
  homeSlug: 'home',
  get contentTypes() {
    return consumer.contentTypes
  },
  locales: ['en'],
}))
vi.mock('#kestrel/build-assets', () => ({ default: [] }))
vi.mock('#kestrel/schemas', () => ({
  get default() {
    return { mode: 'inline', schemas: consumer.schemas }
  },
}))
vi.mock('#kestrel/consumer-pipelines', () => ({
  get pipelines() {
    return consumer.pipelines
  },
}))
vi.mock('#kestrel/consumer-modules', () => ({
  get default() {
    return consumer.modules
  },
}))
vi.mock('#kestrel/consumer-data', () => ({ default: { collections: {} } }))
vi.mock('#kestrel/image-sizes', () => ({ imageSizes: [] }))
vi.mock('#kestrel/migration-files', () => ({ migrationFiles: [] }))
vi.mock('../utils/media-paths', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/media-paths')>()
  return {
    ...actual,
    assertMediaPaths: (...args: Parameters<typeof actual.assertMediaPaths>) => {
      if (consumer.mediaPathFailure !== undefined) throw new Error(consumer.mediaPathFailure)
      actual.assertMediaPaths(...args)
    },
  }
})
vi.mock('../utils/build-check', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/build-check')>()
  return {
    ...actual,
    checkDeliveryBuild: async (...args: Parameters<typeof actual.checkDeliveryBuild>) => {
      if (consumer.deliveryFailure !== undefined) throw new Error(consumer.deliveryFailure)
      await actual.checkDeliveryBuild(...args)
    },
  }
})
vi.mock('../utils/admin-bootstrap', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/admin-bootstrap')>()
  return {
    ...actual,
    bootWithAdminBootstrapCheck: async (...args: Parameters<typeof actual.bootWithAdminBootstrapCheck>) => {
      const kestrel = await actual.bootWithAdminBootstrapCheck(...args)
      const realStop = kestrel.stop.bind(kestrel)
      consumer.teardowns.push(realStop)
      const stop = vi.spyOn(kestrel, 'stop')
      if (consumer.stopFailure !== undefined) stop.mockRejectedValue(consumer.stopFailure)
      consumer.stops.push(stop)
      return kestrel
    },
  }
})

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  for (const teardown of consumer.teardowns.splice(0)) await teardown()
  consumer.stops = []
  consumer.mediaPathFailure = undefined
  consumer.stopFailure = undefined
  consumer.deliveryFailure = undefined
  consumer.contentTypes = {}
  consumer.schemas = {}
})

function tempAppRoot(): string {
  const appRoot = tempDir('kestrel-web-failed-boot-')
  cleanups.push(() => rmSync(appRoot, { recursive: true, force: true }))
  return appRoot
}

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((done) => probe.listen(0, '127.0.0.1', done))
  const address = probe.address()
  await new Promise<void>((done) => probe.close(() => done()))
  if (address === null || typeof address === 'string') throw new Error('no port')
  return address.port
}

async function listensOn(port: number): Promise<boolean> {
  const probe = createServer()
  return new Promise<boolean>((done) => {
    probe.once('error', () => done(true))
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(false)))
  })
}

const SETTINGS = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } }

async function pluginWith(options: {
  http: { port: number } | null
  appRoot?: string
  collections?: Record<string, { kind: 'single' | 'multi'; fields: Record<string, unknown> }>
  limits?: Record<string, unknown>
}) {
  const appRoot = options.appRoot ?? tempAppRoot()
  const collections = options.collections ?? SETTINGS
  const modules = presetModuleConfig({
    dataDir: appRoot,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(appRoot, 'blobs') } },
    model: { locales: ['en'], defaultLocale: 'en', types: collections },
    features: [],
    roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
  })
  const preset = definePreset({ modules, features: [], collections })
  const config = defineConfig({ modules, triggers: preset.triggers, http: options.http })
  consumer.config = config
  consumer.pipelines = [...preset.pipelines]
  consumer.modules = presetModules(config.modules)

  vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
  vi.stubGlobal('useRuntimeConfig', () => ({
    app: { baseURL: '/', buildAssetsDir: '/_nuxt/', cdnURL: '' },
    kestrel: { limits: options.limits ?? {} },
    public: { siteUrl: '' },
  }))
  const { default: plugin, getKestrel, getKestrelState } = await import('./kestrel')

  const nitro = {
    hooks: { beforeEach: () => undefined, hook: () => undefined },
    localFetch: () => Promise.reject(new Error('not rendering in this test')),
  }
  plugin(boundaryCast<Parameters<typeof plugin>[0]>(nitro, 'host'))
  return { getKestrel, getKestrelState }
}

function silenceExit(): void {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- process.exit's signature returns never; the mock must not actually exit the test process
  vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
}

describe('the kestrel Nitro plugin after a check that fails behind boot()', () => {
  it("stops the booted instance before the check's error reaches the caller, and starts no HTTP listener", async () => {
    silenceExit()
    const listen = vi.spyOn(Server.prototype, 'listen')
    consumer.mediaPathFailure = 'media: the public path collides with a route'
    const { getKestrel, getKestrelState } = await pluginWith({ http: { port: 0 } })

    await expect(getKestrel()).rejects.toThrow('media: the public path collides with a route')
    expect(getKestrelState().state).toBe('failed')
    expect(consumer.stops).toHaveLength(1)
    expect(consumer.stops[0]).toHaveBeenCalledTimes(1)
    expect(listen).not.toHaveBeenCalled()
  })

  it('stops the start and the instance when the limit of all request bodies has no room for one upload', async () => {
    const exit = vi.spyOn(process, 'exit')
    silenceExit()
    const error = vi.spyOn(consoleLogger, 'error')
    const listen = vi.spyOn(Server.prototype, 'listen')
    const { getKestrel, getKestrelState } = await pluginWith({
      http: { port: 0 },
      limits: { maxBufferedBodyBytes: 8388608 },
    })

    await expect(getKestrel()).rejects.toThrow(
      /NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES.*at least 10485760.*got 8388608/,
    )
    expect(getKestrelState().state).toBe('failed')
    expect(consumer.stops[0]).toHaveBeenCalledTimes(1)
    expect(listen).not.toHaveBeenCalled()
    expect(exit).toHaveBeenCalledWith(1)
    expect(error.mock.calls.map((call) => String(call[0]))).toContain(
      '  fix NUXT_KESTREL_LIMITS_MAX_BUFFERED_BODY_BYTES and restart',
    )
  })

  it('starts with the smallest limit of all request bodies that is valid', async () => {
    const { getKestrel, getKestrelState } = await pluginWith({
      http: null,
      limits: { maxBufferedBodyBytes: '10485760' },
    })

    await getKestrel()
    expect(getKestrelState().state).toBe('ready')
  })

  it("rejects with the check's error and logs the failure when stop fails as well", async () => {
    silenceExit()
    const error = vi.spyOn(consoleLogger, 'error')
    consumer.mediaPathFailure = 'media: the public path collides with a route'
    consumer.stopFailure = new Error('the teardown failed')
    const { getKestrel, getKestrelState } = await pluginWith({ http: null })

    await expect(getKestrel()).rejects.toThrow('media: the public path collides with a route')
    expect(getKestrelState().state).toBe('failed')
    expect(getKestrelState().error).toContain('media: the public path collides with a route')
    expect(consumer.stops[0]).toHaveBeenCalledTimes(1)
    expect(error.mock.calls.map((call) => JSON.stringify(call))).toEqual(
      expect.arrayContaining([expect.stringContaining('the teardown failed')]),
    )
  })

  it('releases the port and the instance lock when a check fails after start()', async () => {
    silenceExit()
    const port = await freePort()
    const appRoot = tempAppRoot()
    consumer.deliveryFailure = 'delivery: the build check failed'
    const first = await pluginWith({ http: { port }, appRoot })

    await expect(first.getKestrel()).rejects.toThrow('delivery: the build check failed')
    expect(first.getKestrelState().state).toBe('failed')
    expect(await listensOn(port)).toBe(false)

    vi.resetModules()
    consumer.deliveryFailure = undefined
    const second = await pluginWith({ http: { port }, appRoot })
    await second.getKestrel()
    expect(second.getKestrelState().state).toBe('ready')
  }, 30000)

  it('starts no check of the stored bodies for a boot that fails', async () => {
    silenceExit()
    const error = vi.spyOn(consoleLogger, 'error')
    consumer.schemas = { 'pages.body': { type: 'array', items: {} } }
    consumer.contentTypes = {
      pages: {
        kind: 'multi',
        get fields(): never {
          throw new Error('the content model cannot be read')
        },
      },
    }
    consumer.deliveryFailure = 'delivery: the build check failed'
    const pages = {
      pages: {
        kind: 'multi' as const,
        fields: {
          slug: { type: 'slug', localized: true },
          title: { type: 'text', localized: true },
          body: { type: 'json', localized: true },
        },
      },
    }
    const { getKestrel } = await pluginWith({ http: null, collections: { ...SETTINGS, ...pages } })

    await expect(getKestrel()).rejects.toThrow('delivery: the build check failed')
    await new Promise((done) => setTimeout(done, 300))
    expect(error.mock.calls.map((call) => String(call[0])).filter((line) => line.startsWith('blocks:'))).toEqual([])
  })
})
