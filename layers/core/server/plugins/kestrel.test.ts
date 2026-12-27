import { readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineEventHandler, toNodeListener } from 'h3'
import type { EventHandler } from 'h3'
import { consoleLogger, defineConfig } from '@michaelthielemann/kestrel'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import { withBlockMarks } from '../../block-marks'
import type { KestrelHandlers } from '../utils/kestrel-handlers'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

const consumer = vi.hoisted(() => {
  const state: {
    logger: unknown
    config: unknown
    pipelines: unknown[]
    modules: unknown[]
    schemas: Record<string, unknown>
    contentTypes: Record<string, unknown>
    data: unknown
    migrationFiles: string[]
  } = {
    logger: undefined,
    config: undefined,
    pipelines: [],
    modules: [],
    schemas: {},
    contentTypes: {},
    data: { collections: {} },
    migrationFiles: [],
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
vi.mock('#kestrel/consumer-data', () => ({
  get default() {
    return consumer.data
  },
}))
vi.mock('#kestrel/consumer-logger', () => ({
  get default() {
    return consumer.logger ?? consoleLogger
  },
}))
vi.mock('#kestrel/image-sizes', () => ({ imageSizes: [] }))
vi.mock('#kestrel/migration-files', () => ({
  get migrationFiles() {
    return consumer.migrationFiles
  },
}))

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  consumer.logger = undefined
  consumer.schemas = {}
  consumer.contentTypes = {}
  consumer.data = { collections: {} }
  consumer.migrationFiles = []
})

async function serve(handler: EventHandler): Promise<string> {
  const app = createApp()
  app.use(handler)
  const server = createServer(toNodeListener(app))
  await new Promise<void>((resolvePromise) => server.listen(0, '127.0.0.1', resolvePromise))
  cleanups.push(
    () =>
      new Promise<void>((resolvePromise) => {
        server.closeAllConnections()
        server.close(() => resolvePromise())
      }),
  )
  return `http://127.0.0.1:${boundaryCast<AddressInfo>(server.address(), 'host').port}`
}

function routedLikeNitro(nitro: KestrelHandlers): EventHandler {
  return defineEventHandler(async (event) => {
    const handler = event.path.startsWith('/api/') ? await nitro.kestrelHandler : await nitro.publicMediaHandler
    const response: unknown = await handler(event)
    return response
  })
}

function recordOf(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) throw new Error('expected an object')
  return boundaryCast<Record<string, unknown>>(value, 'host')
}

function tempAppRoot(): string {
  const appRoot = tempDir('kestrel-web-nitro-plugin-')
  cleanups.push(() => rmSync(appRoot, { recursive: true, force: true }))
  return appRoot
}

const SETTINGS = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } }

async function startedPlugin(
  appRoot: string,
  collections: Record<string, { kind: 'single' | 'multi'; fields: Record<string, unknown> }> = SETTINGS,
  options: {
    shutdownTimeoutMs?: number
    migrations?: { migrations: unknown[] }
    beforeStart?: () => void | Promise<void>
  } = {},
) {
  const { migrations, beforeStart, ...configOptions } = options
  const features = migrations === undefined ? [] : ['migrations' as const]
  const modules = presetModuleConfig({
    dataDir: appRoot,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(appRoot, 'blobs') } },
    model: { locales: ['en'], defaultLocale: 'en', types: collections },
    features,
    roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    ...(migrations === undefined ? {} : { migrations }),
  })
  const preset = definePreset({ modules, features, collections })
  const config = defineConfig({ modules, triggers: preset.triggers, http: null, ...configOptions })
  consumer.config = config
  consumer.pipelines = [...preset.pipelines]
  consumer.modules = presetModules(config.modules)

  vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
  vi.stubGlobal('useRuntimeConfig', () => ({
    app: { baseURL: '/', buildAssetsDir: '/_nuxt/', cdnURL: '' },
    kestrel: { limits: {} },
    public: { siteUrl: '' },
  }))
  const { default: plugin, getKestrel, getKestrelState } = await import('./kestrel')

  const closeHooks: (() => Promise<void>)[] = []
  const nitro = {
    hooks: {
      beforeEach: () => undefined,
      hook: (name: string, fn: () => Promise<void>) => {
        if (name === 'close') closeHooks.push(fn)
      },
    },
    localFetch: () => Promise.reject(new Error('not rendering in this test')),
  }
  await beforeStart?.()
  plugin(boundaryCast<Parameters<typeof plugin>[0]>(nitro, 'host'))
  cleanups.push(async () => {
    for (const close of closeHooks) await close()
  })
  return { nitro, getKestrel, getKestrelState, closeHooks }
}

const ownWrite = {
  name: 'importSettings',
  steps: [
    'authn.requireUser',
    'authz.requireRole',
    'authz.require:settings.write',
    { atomic: ['content.set:settings'] },
  ],
}

async function collect(warning: { check: string; message: string; hint?: string }): Promise<void> {
  const { collectHostWarning } = await import('../../config/host-warnings')
  collectHostWarning(warning)
}

describe('what the server finds before it boots', () => {
  it("is among the warnings of the manifest, the preset's own included, with one log line each", async () => {
    const warn = vi.spyOn(consoleLogger, 'warn')
    consumer.contentTypes = SETTINGS
    const beforeStart = async (): Promise<void> => {
      await collect({ check: 'preset/probe', message: 'preset: probe', hint: 'change the probe' })
      consumer.pipelines.push(ownWrite)
    }
    const { getKestrel } = await startedPlugin(tempAppRoot(), SETTINGS, { beforeStart })

    const kestrel = await getKestrel()
    const warnings = kestrel.describe().warnings.filter((warning) => warning.code === 'host-warning')
    expect(warnings.find((warning) => warning.check === 'preset/probe')).toEqual({
      code: 'host-warning',
      check: 'preset/probe',
      message: 'preset: probe',
      hint: 'change the probe',
    })
    expect(warnings.find((warning) => warning.check === 'preset/live-write-not-judged')).toEqual(
      expect.objectContaining({
        pipeline: 'importSettings',
        hint: 'run "content.complete:settings" directly before the write, in its atomic group',
      }),
    )
    expect(messages(warn).filter((message) => message === 'preset: probe')).toHaveLength(1)
  })

  it("is written to the log with its pipeline and fix when the start fails before the boot, the layer's own findings included", async () => {
    const warn = vi.spyOn(consoleLogger, 'warn')
    consumer.contentTypes = SETTINGS
    consumer.data = { collections: { nothing: {} } }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- process.exit's signature returns never; the mock must not actually exit the test process
    vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const beforeStart = async (): Promise<void> => {
      await collect({ check: 'preset/probe', message: 'preset: probe', pipeline: 'createPage' })
      consumer.pipelines.push(ownWrite)
    }
    const { getKestrel } = await startedPlugin(tempAppRoot(), SETTINGS, { beforeStart })

    await expect(getKestrel()).rejects.toThrow(/shared\/data.ts/)
    expect(warn.mock.calls.filter(([message]) => message === 'preset: probe')).toEqual([
      ['preset: probe', { check: 'preset/probe', pipeline: 'createPage' }],
    ])
    expect(
      warn.mock.calls.filter(
        ([, context]) => (context as { check?: string } | undefined)?.check === 'preset/live-write-not-judged',
      ),
    ).toEqual([
      [
        expect.stringContaining('pipeline "importSettings"'),
        {
          check: 'preset/live-write-not-judged',
          pipeline: 'importSettings',
          hint: 'run "content.complete:settings" directly before the write, in its atomic group',
        },
      ],
    ])
  })
})

describe("a pipeline of the project's own that writes a document", () => {
  it('is warned about at boot, which goes on', async () => {
    const warn = vi.spyOn(consoleLogger, 'warn')
    consumer.contentTypes = SETTINGS
    const { getKestrel } = await startedPlugin(tempAppRoot(), SETTINGS, {
      beforeStart: () => void consumer.pipelines.push(ownWrite),
    })

    await getKestrel()
    expect(
      messages(warn).filter((message) =>
        message.includes('pipeline "importSettings" writes "settings" without "content.complete:settings"'),
      ),
    ).toHaveLength(1)
  })
})

async function seededPages(appRoot: string, rows: Array<Record<string, unknown>>): Promise<void> {
  const db = createPersistenceSqlite({ file: join(appRoot, 'kestrel.db') }, { logger: silentLogger })
  try {
    await db.ensureCollection('pages', { body__en: 'json' })
    for (const row of rows) await db.createOne('pages', row)
  } finally {
    db.close()
  }
}

const BLOCK_SCHEMA = {
  type: 'array',
  items: { $ref: '#/$defs/node' },
  $defs: {
    node: { oneOf: [{ $ref: '#/$defs/hero' }] },
    hero: {
      type: 'object',
      properties: { type: { const: 'hero' }, props: { type: 'object' } },
      required: ['type'],
      additionalProperties: false,
    },
  },
}
const PAGES = {
  pages: {
    kind: 'multi' as const,
    fields: {
      slug: { type: 'slug', localized: true },
      title: { type: 'text', localized: true },
      body: { type: 'json', localized: true },
    },
  },
}
const STORED_BODIES = /stored document\(s\) hold a body that does not match the schema/

function messages(spy: { mock: { calls: unknown[][] } }): string[] {
  return spy.mock.calls.map((call) => String(call[0]))
}

describe('the kestrel Nitro plugin', () => {
  it('writes a request to the logger of the project', async () => {
    const info: string[] = []
    consumer.logger = {
      step: () => undefined,
      info: (message: string) => {
        info.push(message)
      },
      error: () => undefined,
    }
    const plugin = await startedPlugin(tempAppRoot())
    const base = await serve(routedLikeNitro(boundaryCast<KestrelHandlers>(plugin.nitro, 'host')))
    await plugin.getKestrel()
    const response = await fetch(`${base}/api/ready`)
    await response.text()
    expect(info.length).toBeGreaterThan(0)
  })

  it('writes the report of its boot into the file KESTREL_BOOT_REPORT names, and none without the variable', async () => {
    const appRoot = tempAppRoot()
    const report = join(appRoot, 'out', 'boot-report.json')
    vi.stubEnv('KESTREL_BOOT_REPORT', report)
    cleanups.push(() => vi.unstubAllEnvs())
    const { getKestrel } = await startedPlugin(appRoot)
    await getKestrel()
    expect(JSON.parse(readFileSync(report, 'utf8'))).toEqual({
      schema: 1,
      localStart: false,
      namedTables: [
        { module: 'content/default', instanceState: ['content_model'], settled: [] },
        { module: 'site/default', instanceState: ['site_docs', 'site_paths', 'site_runs', 'site_meta'], settled: [] },
      ],
      warnings: [],
    })
  })

  it('starts no scheduler and no event consumer and warns when KESTREL_LOCAL_START is 1, and does not warn without it', async () => {
    const warn = vi.spyOn(consoleLogger, 'warn')
    const notice = /scheduled and event-triggered pipelines are off/
    const { getKestrel } = await startedPlugin(tempAppRoot())
    await getKestrel()
    expect(messages(warn).filter((message) => notice.test(message))).toEqual([])
    vi.resetModules()
    vi.stubEnv('KESTREL_LOCAL_START', '1')
    cleanups.push(() => vi.unstubAllEnvs())
    const appRoot = tempAppRoot()
    const report = join(appRoot, 'out', 'boot-report.json')
    vi.stubEnv('KESTREL_BOOT_REPORT', report)
    const local = await startedPlugin(appRoot)
    await local.getKestrel()
    expect(messages(warn).filter((message) => notice.test(message))).toHaveLength(1)
    expect(JSON.parse(readFileSync(report, 'utf8'))).toMatchObject({ localStart: true })
  }, 30000)

  it('attaches the API handler for /api and the public media handler for /media/** to the Nitro app', async () => {
    const appRoot = tempAppRoot()
    const warn = vi.spyOn(consoleLogger, 'warn')
    const { nitro, getKestrel } = await startedPlugin(appRoot)

    const kestrel = await getKestrel()
    const login = recordOf(
      (
        await kestrel.run('login', {
          trigger: { kind: 'http', name: 'POST /login' },
          body: { username: 'admin', password: 'change-me' },
        })
      ).result,
    )
    const upload = recordOf(
      (
        await kestrel.run('uploadMedia', {
          trigger: { kind: 'http', name: 'POST /media' },
          headers: { authorization: `Bearer ${String(login.token)}` },
          files: [{ field: 'file', filename: 'a.png', contentType: 'image/png', data: new Uint8Array([1, 2, 3, 4]) }],
        })
      ).result,
    )
    const id = String(upload.id)
    const path = String(upload.path)

    const base = await serve(routedLikeNitro(boundaryCast<KestrelHandlers>(nitro, 'host')))

    expect((await fetch(`${base}${path}`)).status).toBe(200)
    expect((await fetch(`${base}/media/${id}`)).status).toBe(404)
    const apiItem = await fetch(`${base}/api/media/${id}`)
    expect(apiItem.status).toBe(200)
    expect(await apiItem.json()).toMatchObject({ id, path })
    expect(messages(warn).filter((message) => STORED_BODIES.test(message))).toEqual([])
  })

  it('warns after the start with the number of stored documents whose body does not match the bundled block schema', async () => {
    const appRoot = tempAppRoot()
    await seededPages(appRoot, [
      { id: 'p1', body__en: [{ type: 'banner' }] },
      { id: 'p2', body__en: [{ type: 'hero', props: {} }] },
      { id: 'p3', body__en: [{ type: 'teaser' }] },
    ])
    consumer.schemas = { 'pages.body': BLOCK_SCHEMA }
    consumer.contentTypes = PAGES
    const warn = vi.spyOn(consoleLogger, 'warn')
    const error = vi.spyOn(consoleLogger, 'error')
    const { getKestrel, getKestrelState } = await startedPlugin(appRoot, { ...SETTINGS, ...PAGES })

    await getKestrel()
    expect(getKestrelState().state).toBe('ready')
    await vi.waitFor(() =>
      expect(messages(warn).filter((message) => STORED_BODIES.test(message))).toEqual([
        expect.stringContaining('blocks: 2 stored document(s)'),
      ]),
    )
    expect(messages(error)).toEqual([])
  })

  it('protects the blocks in a body with a schema of the project like those of the block schema', async () => {
    const blocks = {
      ...BLOCK_SCHEMA,
      $defs: {
        ...BLOCK_SCHEMA.$defs,
        hero: {
          type: 'object',
          properties: {
            type: { const: 'hero' },
            props: { type: 'object', properties: { text: { type: 'string', format: 'html' } } },
          },
          required: ['type'],
        },
      },
    }
    const own = { type: 'array', maxItems: 3 }
    const notes = { notes: { kind: 'multi' as const, fields: { body: { type: 'json' } } } }
    consumer.schemas = { 'pages.body': blocks, 'notes.body': own }
    consumer.contentTypes = { ...SETTINGS, ...PAGES, ...notes }
    const { getKestrel } = await startedPlugin(tempAppRoot(), { ...SETTINGS, ...PAGES, ...notes })

    const { config } = await getKestrel()
    const { defaults } =
      config.modules.find(({ use }) => use === '@michaelthielemann/kestrel-validate-jsonschema') ?? {}
    expect(recordOf(defaults?.values.schemas)['notes.body']).toEqual(withBlockMarks(own, blocks))
  })

  it('starts when the check of stored bodies fails, and logs the failure', async () => {
    const appRoot = tempAppRoot()
    await seededPages(appRoot, [{ id: 'p1', body__en: [{ type: 'banner' }] }])
    consumer.schemas = { 'pages.body': BLOCK_SCHEMA }
    consumer.contentTypes = {
      pages: {
        kind: 'multi',
        get fields(): never {
          throw new Error('the content model cannot be read')
        },
      },
    }
    const error = vi.spyOn(consoleLogger, 'error')
    const { getKestrel, getKestrelState } = await startedPlugin(appRoot, { ...SETTINGS, ...PAGES })

    await getKestrel()
    expect(getKestrelState().state).toBe('ready')
    await vi.waitFor(() =>
      expect(messages(error)).toContain(
        'blocks: the stored page bodies could not be checked against the schemas of this build',
      ),
    )
  })

  describe('the stop deadline at the close hook', () => {
    async function closedWith(env: string | undefined, options: { shutdownTimeoutMs?: number }): Promise<unknown> {
      vi.stubEnv('NITRO_SHUTDOWN_TIMEOUT', env)
      const { getKestrel, closeHooks } = await startedPlugin(tempAppRoot(), SETTINGS, options)
      const kestrel = await getKestrel()
      const stop = vi.spyOn(kestrel, 'stop')
      for (const close of closeHooks.splice(0)) await close()
      expect(stop).toHaveBeenCalledTimes(1)
      return stop.mock.calls[0]?.[0]
    }

    afterEach(() => {
      vi.unstubAllEnvs()
    })

    it('gives stop half of NITRO_SHUTDOWN_TIMEOUT when the config sets no shutdownTimeoutMs', async () => {
      expect(await closedWith('4000', {})).toEqual({ timeoutMs: 2000 })
    })

    it('rounds the half down', async () => {
      expect(await closedWith('4001', {})).toEqual({ timeoutMs: 2000 })
    })

    it('gives stop half of the 30000 ms server default when NITRO_SHUTDOWN_TIMEOUT is not set', async () => {
      expect(await closedWith(undefined, {})).toEqual({ timeoutMs: 15000 })
    })

    it.each(['', '0', '-4000', 'soon'])(
      'gives stop half of the 30000 ms server default when NITRO_SHUTDOWN_TIMEOUT is %j',
      async (value) => {
        expect(await closedWith(value, {})).toEqual({ timeoutMs: 15000 })
      },
    )

    it('keeps the shutdownTimeoutMs of the config when NITRO_SHUTDOWN_TIMEOUT is not set', async () => {
      expect(await closedWith(undefined, { shutdownTimeoutMs: 20000 })).toBeUndefined()
    })

    it('keeps the shutdownTimeoutMs of the config over NITRO_SHUTDOWN_TIMEOUT', async () => {
      expect(await closedWith('4000', { shutdownTimeoutMs: 20000 })).toBeUndefined()
    })
  })

  it('refuses to start when shared/data.ts names a collection no data files are written of', async () => {
    consumer.data = { collections: { team: { fields: ['name'] } } }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- process.exit's signature returns never; the mock must not actually exit the test process
    vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const { getKestrel } = await startedPlugin(tempAppRoot())

    await expect(getKestrel()).rejects.toThrow(/shared\/data\.ts names team, but the site has no delivery-static/)
  })

  it('refuses to start with the cause and the fix when shared/data.ts has no default export', async () => {
    consumer.data = undefined
    // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- process.exit's signature returns never; the mock must not actually exit the test process
    vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const { getKestrel } = await startedPlugin(tempAppRoot())

    await expect(getKestrel()).rejects.toThrow(
      /shared\/data\.ts has no default export of defineCollectionData\(\) \(fix: /,
    )
  })

  describe('the migrations wiring check at the start', () => {
    const WIRING = /migrations directory holds 2 file\(s\)/

    it('refuses to start when migration files exist and the migrations module entry lists none', async () => {
      consumer.migrationFiles = ['001-rename-hero.ts', '002-drop-teaser.ts']
      // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- process.exit's signature returns never; the mock must not actually exit the test process
      const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
      const { getKestrel, getKestrelState } = await startedPlugin(tempAppRoot(), SETTINGS, {
        migrations: { migrations: [] },
      })

      await expect(getKestrel()).rejects.toThrow(WIRING)
      expect(getKestrelState().state).toBe('failed')
      expect(getKestrelState().error).toMatch(WIRING)
      expect(exit).toHaveBeenCalledWith(1)
    })

    it('is silent when the entry lists the migrations', async () => {
      consumer.migrationFiles = ['001-rename-hero.ts', '002-drop-teaser.ts']
      const warn = vi.spyOn(consoleLogger, 'warn')
      const migration = { id: '001-rename-hero', collection: 'settings', up: () => undefined }
      const { getKestrel } = await startedPlugin(tempAppRoot(), SETTINGS, { migrations: { migrations: [migration] } })

      await getKestrel()
      expect(messages(warn).filter((message) => WIRING.test(message))).toEqual([])
    })

    it('is silent without a migrations module entry', async () => {
      consumer.migrationFiles = ['001-rename-hero.ts', '002-drop-teaser.ts']
      const warn = vi.spyOn(consoleLogger, 'warn')
      const { getKestrel } = await startedPlugin(tempAppRoot())

      await getKestrel()
      expect(messages(warn).filter((message) => WIRING.test(message))).toEqual([])
    })
  })
})
