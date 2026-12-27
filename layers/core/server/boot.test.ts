import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import {
  boot,
  defineConfig,
  defineModule,
  definePipeline,
  effectiveModuleConfig,
  isOk,
  KestrelBootError,
  type Kestrel,
  type Logger,
  type ModuleDefinition,
} from '@michaelthielemann/kestrel'
import { failure } from '@michaelthielemann/kestrel/errors'
import { err } from '@michaelthielemann/kestrel/result'
import { stepFactory } from '@michaelthielemann/kestrel/context'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import { BLOBSTORE } from '@michaelthielemann/kestrel-contracts/blobstore'
import { NOTES_CORRECTIONS, unmergedCorrections } from '@michaelthielemann/kestrel-contracts/helpers/corrections'
import referencesDefault from '@michaelthielemann/kestrel-references-default'
import insights from '@michaelthielemann/kestrel-insights'
import persistenceSqlite from '@michaelthielemann/kestrel-persistence-sqlite'
import replicationSqlite from '@michaelthielemann/kestrel-replication-sqlite'
import { presetModules } from '#kestrel/modules'
import { definePreset, featureOrder, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature, PresetModuleConfigOptions, PresetPipelineChanges, PresetStep } from '#kestrel/pipelines'
import { bootPlaygroundPreset } from './__fixtures__/boot-preset'
import { ATOMIC_SAFE_STEPS } from '../pipelines/atomic-safe'
import { CONTENT_WRITE_STEP } from '../pipelines/compose'
import { GUARDED_WRITE } from '../pipelines/precondition'
import { PARAM_WRITING_STEPS, REQUEST_BOUND_READS, REQUEST_BOUND_STEPS } from '../pipelines/request-bound'
import { uploadLimits } from './utils/limits'
import { inlineTypesFor } from './utils/inline-types'
import { bootWithAdminBootstrapCheck } from './utils/admin-bootstrap'
import { withFieldGrantHint } from './utils/field-grant-hint'
import { layerBootInput } from './utils/boot-input'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { servedInput } from './__fixtures__/served-input'

interface CollectedLog {
  level: 'info' | 'warn' | 'error'
  message: string
  data?: Record<string, unknown>
}

function collectingLogger(): Logger & { entries: CollectedLog[] } {
  const entries: CollectedLog[] = []
  return {
    entries,
    step: () => {},
    info: (message, data) => entries.push({ level: 'info', message, data }),
    warn: (message, data) => entries.push({ level: 'warn', message, data }),
    error: (message, data) => entries.push({ level: 'error', message, data }),
  }
}

const SOLE_ADMIN = 'sole admin account'

function notInfo(entries: readonly CollectedLog[]): string[] {
  return entries
    .filter((entry) => entry.level !== 'info')
    .map((entry) =>
      /^authn\/multi: only one active account holds "users\.manage"/.test(entry.message) ? SOLE_ADMIN : entry.message,
    )
}

function recordingSetup(mod: ModuleDefinition, order: string[]): ModuleDefinition {
  return {
    ...mod,
    setup: async (...args: Parameters<ModuleDefinition['setup']>) => {
      const instance = await mod.setup(...args)
      order.push(mod.name)
      return instance
    },
  }
}

function asFeatures(names: readonly string[]): Feature[] {
  const known = new Set<string>(featureOrder)
  const result = names.filter((name): name is Feature => known.has(name))
  if (result.length !== names.length) throw new Error(`unexpected feature name(s) in ${JSON.stringify(names)}`)
  return result
}

async function bootPlaygroundModel(
  features: Feature[],
  prefix: string,
  migrations?: { migrations: []; mode: 'check' },
): Promise<readonly unknown[]> {
  return bootPlaygroundModelWith(features, prefix, migrations, (kestrel) => kestrel.warnings)
}

async function playgroundProject() {
  const { contentModel, contentTypes } = await import('../../../playground/shared/model')
  const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
  const { default: fieldTypes } = await import('../../../playground/shared/field-types')
  return {
    contentModel: { ...contentModel },
    contentTypes: { ...contentTypes },
    collectionsUi: { ...collectionsUi },
    fieldTypes: { ...fieldTypes },
  }
}

type Project = Awaited<ReturnType<typeof playgroundProject>>

async function scaffoldedProject(root: string, features: readonly Feature[]): Promise<Project> {
  const { projectFiles, readVersions } = await import('../../../packages/create-kestrel/src/scaffold.mjs')
  const packageRoot = fileURLToPath(new URL('../../../packages/create-kestrel/', import.meta.url))
  const answers = {
    name: 'tides',
    packageManager: 'pnpm',
    defaultLocale: 'de',
    locales: ['de', 'en'],
    timeZone: 'UTC',
    features: features.filter((feature) => feature !== 'ratelimit'),
    blobstore: 'filesystem',
    adminUser: 'admin',
    password: 'long-enough-phrase',
  }
  const files = boundaryCast<Map<string, string>>(
    projectFiles(answers, readVersions(packageRoot), join(packageRoot, 'template')),
    'host',
  )
  mkdirSync(join(root, 'shared'))
  for (const name of ['shared/model.ts', 'shared/collections-ui.ts'])
    writeFileSync(join(root, name), files.get(name) ?? '')
  const load = async <T>(name: string): Promise<T> =>
    boundaryCast<T>(await import(pathToFileURL(join(root, name)).href), 'host')
  const { contentModel, contentTypes } = await load<Pick<Project, 'contentModel' | 'contentTypes'>>('shared/model.ts')
  const { default: collectionsUi } = await load<{ default: Project['collectionsUi'] }>('shared/collections-ui.ts')
  return { contentModel, contentTypes, collectionsUi, fieldTypes: {} }
}

async function bootPlaygroundModelWith<T>(
  features: Feature[],
  prefix: string,
  migrations: { migrations: []; mode: 'check' } | undefined,
  read: (kestrel: Kestrel) => T,
  extra: Partial<PresetModuleConfigOptions> = {},
  changes: PresetPipelineChanges = {},
  project: (root: string) => Promise<Project> = playgroundProject,
): Promise<T> {
  const root = tempDir(prefix)
  const { contentModel, contentTypes, collectionsUi, fieldTypes } = await project(root)
  try {
    const modules = presetModuleConfig({
      dataDir: root,
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(root, 'blobs') } },
      model: contentModel,
      features,
      ...replicationFor(features),
      collectionsUi,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'] },
      bootstrap: {
        username: 'admin',
        passwordHash:
          'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
      },
      ...(migrations === undefined ? {} : { migrations }),
      ...(features.includes('audit') ? { audit: { retentionDays: 90 } } : {}),
      ...extra,
    })
    const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, fieldTypes, ...changes })
    const config = defineConfig({ modules, triggers: preset.triggers, http: null })
    const bootedModules = presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights })
    const kestrel = await boot({
      ...layerBootInput({
        config: { ...config, http: null },
        modules: bootedModules,
        pipelines: preset.pipelines,
        bundledSchemas: { mode: 'none', schemas: {} },
      }),
      logger: collectingLogger(),
    })
    try {
      await kestrel.start()
      return read(kestrel)
    } finally {
      await kestrel.stop()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const GUARDED_CONTENT_WRITES = ['create', 'remove', 'removeTranslation', 'set', 'update']
const PRECONDITION_CONTENT_WRITES = ['markTranslationCurrent', 'removeTranslation', 'set', 'update']
const UNGUARDED_CONTENT_WRITES = [
  'anonymizeTrashActor',
  'createWithId',
  'dropTrash',
  'markTranslationCurrent',
  'purgeTrash',
  'trash',
  'trashTranslation',
]

function replicationFor(features: readonly string[]): { replication?: { siteId: string } } {
  return features.includes('replication') ? { replication: { siteId: 'test-site' } } : {}
}

describe('boot', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  describe('playground config', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-')
      process.env.KESTREL_APP_ROOT = appRoot
      process.env.NUXT_PUBLIC_SITE_URL = 'https://example.org'
      process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
        new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
      )
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      delete process.env.NUXT_PUBLIC_SITE_URL
      delete process.env.KESTREL_BLOCK_SCHEMA
      rmSync(appRoot, { recursive: true, force: true })
    })

    it('boots, runs the login pipeline through the real runner and derives module limits from the booted registry', async () => {
      const { default: config, preset } = await import('../../../playground/kestrel.config')
      const setupOrder: string[] = []
      const modules = presetModules(config.modules, {
        '@michaelthielemann/kestrel-insights': insights,
        '@michaelthielemann/kestrel-replication-sqlite': recordingSetup(replicationSqlite, setupOrder),
        '@michaelthielemann/kestrel-persistence-sqlite': recordingSetup(persistenceSqlite, setupOrder),
      })
      const logger = collectingLogger()

      const input = servedInput({ config: { ...config, http: null }, modules, pipelines: preset.pipelines, logger })
      const kestrel = await boot(input)
      try {
        expect(kestrel.pipelines.size).toBe(input.pipelines.length)
        expect([...kestrel.pipelines.keys()]).toEqual(
          expect.arrayContaining(preset.pipelines.map((pipeline) => pipeline.name)),
        )
        expect(notInfo(logger.entries)).toEqual([SOLE_ADMIN])
        expect(kestrel.warnings, `unexpected boot warnings: ${JSON.stringify(kestrel.warnings)}`).toEqual([])

        const replicationIndex = setupOrder.indexOf('replication/sqlite')
        const persistenceIndex = setupOrder.indexOf('persistence/sqlite')
        expect(
          replicationIndex,
          `expected replication/sqlite's setup() to have run, order was ${JSON.stringify(setupOrder)}`,
        ).toBeGreaterThanOrEqual(0)
        expect(
          persistenceIndex,
          `expected persistence/sqlite's setup() to have run, order was ${JSON.stringify(setupOrder)}`,
        ).toBeGreaterThanOrEqual(0)
        expect(
          replicationIndex,
          `replication/sqlite must be set up before persistence/sqlite so a restore runs before the file is opened; order was ${JSON.stringify(setupOrder)}`,
        ).toBeLessThan(persistenceIndex)

        await kestrel.start()

        const login = await kestrel.run('login', {
          trigger: { kind: 'http', name: 'POST /login' },
          body: { username: 'admin', password: 'change-me' },
        })
        expect(login.status).toBe(200)

        const persistence = kestrel.contracts.find(PERSISTENCE)
        if (persistence === undefined) throw new Error('expected the booted instance to provide persistence@2')
        const auditEntries = await persistence.findMany(
          'audit_entries',
          { event: 'auth.loggedIn' },
          { withTotal: true },
        )
        if (!isOk(auditEntries)) throw new Error('expected the audit_entries query to succeed')
        expect(auditEntries.value.total).toBeGreaterThan(0)

        const limits = uploadLimits(kestrel, modules, config.modules)
        expect(limits.maxBodyBytes).toBe(5242880 + 1024 * 1024)
        expect(inlineTypesFor(kestrel, modules)).toContain('image/svg+xml')
      } finally {
        await kestrel.stop()
      }
    }, 10000)
  })

  describe('playground config with the eventsQueue feature', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-queue-')
      process.env.KESTREL_APP_ROOT = appRoot
      process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
        new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
      )
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      delete process.env.KESTREL_BLOCK_SCHEMA
      rmSync(appRoot, { recursive: true, force: true })
    })

    it('boots and starts with the bus plus events-queue instead of events-direct', async () => {
      const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
      const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
      const { default: fieldTypes } = await import('../../../playground/shared/field-types')
      const dataDir = appRoot
      const eventsQueueFeatures = [...features, 'eventsQueue'] as const
      vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.org')

      const modules = presetModuleConfig({
        dataDir,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(dataDir, 'blobs') },
        },
        model: contentModel,
        features: eventsQueueFeatures,
        ...replicationFor(eventsQueueFeatures),
        collectionsUi,
        fieldTypes,
        audit: { retentionDays: 365 },
        robots: { policy: 'disallow' },
        roles: {
          roles: { admin: ['*'] },
          anonymous: ['media.read'],
        },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
      })
      const preset = definePreset({
        modules,
        features: eventsQueueFeatures,
        collections: contentTypes,
        collectionsUi,
        fieldTypes,
      })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const bootedModules = presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights })
      const logger = collectingLogger()

      const kestrel = await boot(
        servedInput({ config: { ...config, http: null }, modules: bootedModules, pipelines: preset.pipelines, logger }),
      )
      try {
        expect(config.modules.some((m) => m.use === '@michaelthielemann/kestrel-events-queue')).toBe(true)
        expect(config.modules.some((m) => m.use === '@michaelthielemann/kestrel-events-inmemory')).toBe(true)
        expect(config.modules.some((m) => m.use === '@michaelthielemann/kestrel-events-direct')).toBe(false)
        expect(notInfo(logger.entries)).toEqual([SOLE_ADMIN])
        expect(kestrel.warnings, `unexpected boot warnings: ${JSON.stringify(kestrel.warnings)}`).toEqual([])

        await kestrel.start()
      } finally {
        await kestrel.stop()
      }
    })

    it('answers what a step corrected on every write that corrects, for every caller', async () => {
      const booted = await bootPlaygroundPreset(appRoot, undefined, {
        features: ['eventsQueue', 'transfer', 'workflow', 'mfa'],
        mfa: { secretKey: '5a'.repeat(32) },
        migrations: { migrations: [] },
      })
      try {
        const manifest = booted.kestrel.describe()
        const correcting = manifest.pipelines
          .filter(({ steps }) => steps.some(({ description }) => description.writes?.includes(NOTES_CORRECTIONS)))
          .map(({ name }) => name)
        expect(correcting).toEqual(
          expect.arrayContaining([
            'createUser',
            'updateUser',
            'createPage',
            'updatePage',
            'setRedirects',
            'uploadMedia',
            'updateMedia',
            'createMediaFolder',
            'renameMediaFolder',
          ]),
        )
        expect(unmergedCorrections(manifest)).toEqual([])
      } finally {
        await booted.kestrel.stop()
      }
    })

    it("keeps atomic-safe.ts's step set in sync with every module's atomicSafe declaration", async () => {
      const booted = await bootPlaygroundPreset(appRoot, undefined, {
        features: ['eventsQueue', 'transfer', 'workflow', 'mfa'],
        mfa: { secretKey: '5a'.repeat(32) },
        migrations: { migrations: [] },
      })
      try {
        const manifest = booted.kestrel.describe()
        const atomicSafeInManifest = new Set(
          manifest.steps.filter((step) => step.description.atomicSafe === true).map((step) => step.name),
        )
        const missingFromSet = [...atomicSafeInManifest].filter((name) => !ATOMIC_SAFE_STEPS.has(name))
        const staleInSet = [...ATOMIC_SAFE_STEPS].filter((name) => !atomicSafeInManifest.has(name))
        expect(
          missingFromSet,
          `atomic-safe.ts is missing step(s) the booted manifest marks atomicSafe: ${missingFromSet.join(', ')}`,
        ).toEqual([])
        expect(
          staleInSet,
          `atomic-safe.ts has step(s) the booted manifest no longer marks atomicSafe: ${staleInSet.join(', ')}`,
        ).toEqual([])
      } finally {
        await booted.kestrel.stop()
      }
    })
  })

  describe('playground config with the eventsQueue feature and no event-triggering feature', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-idle-queue-')
      process.env.KESTREL_APP_ROOT = appRoot
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      rmSync(appRoot, { recursive: true, force: true })
    })

    it('boots and starts with an empty warning list, the queue idle from the start', async () => {
      const collections = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } }
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs') },
        },
        model: { types: collections },
        features: ['eventsQueue'],
        roles: { roles: { admin: ['*'] }, anonymous: [] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
      })
      const preset = definePreset({ modules, features: ['eventsQueue'], collections })
      expect(preset.triggers.some((trigger) => 'event' in trigger)).toBe(false)

      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const bootedModules = presetModules(config.modules)
      const logger = collectingLogger()

      const kestrel = await boot({
        config: { ...config, http: null },
        modules: bootedModules,
        pipelines: preset.pipelines,
        logger,
      })
      try {
        expect(notInfo(logger.entries)).toEqual([SOLE_ADMIN])
        expect(kestrel.warnings, `unexpected boot warnings: ${JSON.stringify(kestrel.warnings)}`).toEqual([])

        await kestrel.start()
      } finally {
        await kestrel.stop()
      }
    })
  })

  describe("the scaffold's default feature set", () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-scaffold-default-')
      process.env.KESTREL_APP_ROOT = appRoot
      process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
        new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
      )
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      delete process.env.KESTREL_BLOCK_SCHEMA
      rmSync(appRoot, { recursive: true, force: true })
    })

    it('boots and starts with an empty warning list and relays page publishing, exactly as a freshly scaffolded project would', async () => {
      const { DEFAULT_FEATURES } = await import('../../../packages/create-kestrel/src/features.mjs')
      const { contentModel, contentTypes } = await import('../../../playground/shared/model')
      const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
      const { default: fieldTypes } = await import('../../../playground/shared/field-types')
      const features = asFeatures(DEFAULT_FEATURES)
      vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.org')

      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs') },
        },
        model: contentModel,
        features,
        ...replicationFor(features),
        collectionsUi,
        fieldTypes,
        robots: { policy: 'allow' },
        audit: { retentionDays: 90 },
        roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
      })
      const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, fieldTypes })
      const queueEntry = modules.find((entry) => entry.use === '@michaelthielemann/kestrel-events-queue')
      expect(queueEntry === undefined ? undefined : effectiveModuleConfig(queueEntry)).toMatchObject({
        relayPipelines: ['publishPage', 'unpublishPage'],
      })

      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const bootedModules = presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights })
      const logger = collectingLogger()

      const kestrel = await boot({
        config: { ...config, http: null },
        modules: bootedModules,
        pipelines: preset.pipelines,
        logger,
      })
      try {
        expect(notInfo(logger.entries)).toEqual([SOLE_ADMIN])
        expect(kestrel.warnings, `unexpected boot warnings: ${JSON.stringify(kestrel.warnings)}`).toEqual([])

        await kestrel.start()

        const login = await kestrel.run('login', {
          trigger: { kind: 'http', name: 'POST /login' },
          body: { username: 'admin', password: 'change-me' },
        })
        expect(login.status).toBe(200)
        if (login.result === undefined || typeof login.result !== 'object' || !('token' in login.result))
          throw new Error('expected the login run to produce a token')
        const token = String(login.result.token)

        const create = await kestrel.run('createPage', {
          trigger: { kind: 'http', name: 'POST /pages' },
          headers: { authorization: `Bearer ${token}` },
          body: {
            locale: 'de',
            slug: 'scaffold-default-boot',
            title: 'Scaffold default boot',
            status: 'published',
            body: [],
            accent: '#123456',
          },
        })
        expect(create.status).toBe(200)
        const events =
          create.result !== undefined && typeof create.result === 'object' && '_events' in create.result
            ? create.result._events
            : undefined
        const pipelines: unknown =
          typeof events === 'object' && events !== null ? Reflect.get(events, 'pipelines') : undefined
        expect(pipelines).toContainEqual(expect.objectContaining({ pipeline: 'publishPage', status: 'done' }))
        expect(pipelines).toContainEqual(expect.objectContaining({ pipeline: 'pageDependents', status: 'queued' }))
      } finally {
        await kestrel.stop()
      }
    })

    it('refuses the 21st sign-in request from one address within the window with 429', async () => {
      const { DEFAULT_FEATURES } = await import('../../../packages/create-kestrel/src/features.mjs')
      const { contentModel, contentTypes } = await import('../../../playground/shared/model')
      const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
      const { default: fieldTypes } = await import('../../../playground/shared/field-types')
      const features = asFeatures(DEFAULT_FEATURES)
      const loginRoot = tempDir('kestrel-web-boot-login-limit-')

      try {
        const modules = presetModuleConfig({
          dataDir: loginRoot,
          blobstore: {
            use: '@michaelthielemann/kestrel-blobstore-filesystem',
            config: { root: resolve(loginRoot, 'blobs') },
          },
          model: contentModel,
          features,
          ...replicationFor(features),
          collectionsUi,
          fieldTypes,
          roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
          bootstrap: {
            username: 'admin',
            passwordHash:
              'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
          },
        })
        const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, fieldTypes })
        const config = defineConfig({ modules, triggers: preset.triggers, http: null })
        const bootedModules = presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights })
        const kestrel = await boot({
          config: { ...config, http: null },
          modules: bootedModules,
          pipelines: preset.pipelines,
          logger: collectingLogger(),
        })

        try {
          await kestrel.start()
          const statuses: number[] = []
          for (let attempt = 0; attempt < 21; attempt++) {
            const login = await kestrel.run('login', {
              trigger: { kind: 'http', name: 'POST /login' },
              ip: '192.0.2.10',
              body: { username: `nobody-${attempt}`, password: `wrong-password-${attempt}` },
            })
            statuses.push(login.status)
          }
          expect(statuses.slice(0, 20).every((status) => status !== 429)).toBe(true)
          expect(statuses[20]).toBe(429)
        } finally {
          await kestrel.stop()
        }
      } finally {
        rmSync(loginRoot, { recursive: true, force: true })
      }
    })

    it('boots and starts a project scaffolded with --features delivery alone, which brings sanitizeSvg along', async () => {
      const { resolveOptions } = await import('../../../packages/create-kestrel/src/args.mjs')
      const resolved = resolveOptions(['--features', 'delivery'], {})
      expect(resolved.errors).toEqual([])
      const features = asFeatures(resolved.options.features ?? [])
      expect(features).toEqual(['sanitizeSvg', 'delivery'])
      const warnings = await bootPlaygroundModel(features, 'kestrel-web-boot-delivery-only-')
      expect(warnings, `unexpected boot warnings: ${JSON.stringify(warnings)}`).toEqual([])
    })

    it('boots delivery with replication, insights and migrations but without revisions, with a mounted collection, without a boot warning', async () => {
      const { contentTypes } = await import('../../../playground/shared/model')
      expect(contentTypes.blog?.mount).toBe(true)
      const features: Feature[] = [
        'references',
        'links',
        'delivery',
        'redirects',
        'replication',
        'ratelimit',
        'audit',
        'sanitizeSvg',
        'images',
        'insights',
        'migrations',
      ]
      const warnings = await bootPlaygroundModel(features, 'kestrel-web-boot-no-revisions-', {
        migrations: [],
        mode: 'check',
      })
      expect(warnings, `unexpected boot warnings: ${JSON.stringify(warnings)}`).toEqual([])
    })

    it('boots every feature without an authz/roles warning, its public writes and permissionless pipelines listed', async () => {
      const warnings = await bootPlaygroundModel([...featureOrder], 'kestrel-web-boot-every-feature-', {
        migrations: [],
        mode: 'check',
      })
      const authz = warnings.filter(
        (warning) =>
          typeof warning === 'object' && warning !== null && 'module' in warning && warning.module === 'authz/roles',
      )
      expect(authz, `authz/roles warnings: ${JSON.stringify(authz)}`).toEqual([])
    })

    it.each<[string, string, PresetPipelineChanges]>([
      [
        'the cron is overridden without the step that reports',
        'missed-schedules-not-reported',
        { overrides: { emitDueTransitions: ['workflow.emitDue'] } },
      ],
      ['the pipeline of a collection is excluded', 'schedule-event-without-trigger', { exclude: ['inboxPageMissed'] }],
    ])('warns at boot that nobody hears of a missed step when %s', async (_, code, changes) => {
      const warnings = await bootPlaygroundModelWith(
        [...featureOrder],
        'kestrel-web-boot-missed-',
        { migrations: [], mode: 'check' },
        (kestrel) => JSON.stringify(kestrel.warnings),
        {},
        changes,
      )
      expect(warnings).toContain(code)
    })

    it('boots every feature with working copies on, without a warning, and mirrors keepLive into the import pipelines', async () => {
      const booted = await bootPlaygroundModelWith(
        [...featureOrder],
        'kestrel-web-boot-working-copies-',
        { migrations: [], mode: 'check' },
        (kestrel) => ({
          warnings: kestrel.warnings,
          pipelines: kestrel
            .describe()
            .pipelines.map((pipeline) => ({ name: pipeline.name, steps: pipeline.steps.map((step) => step.spec) })),
        }),
        { revisions: { workingCopy: true } },
      )
      expect(booted.warnings, `unexpected boot warnings: ${JSON.stringify(booted.warnings)}`).toEqual([])
      const steps = (name: string) => booted.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? []
      expect(steps('applyPageWorkingCopy')).toContain('revisions.applyCopy:pages')
      expect(steps('updatePage')).toContain('revisions.keepLive:pages')
      expect(
        booted.pipelines.some((pipeline) => pipeline.steps.includes('revisions.keepLive:pages?origin=import')),
      ).toBe(true)
    })

    it.each([[false], [true]])(
      'boots a scaffolded project with every feature without a boot warning, working copies on: %s',
      async (workingCopy) => {
        const features = [...featureOrder]
        const warnings = await bootPlaygroundModelWith(
          features,
          'kestrel-web-boot-scaffold-',
          { migrations: [], mode: 'check' },
          (kestrel) => kestrel.warnings,
          workingCopy ? { revisions: { workingCopy } } : {},
          {},
          (root) => scaffoldedProject(root, features),
        )
        expect(warnings, `unexpected boot warnings: ${JSON.stringify(warnings)}`).toEqual([])
      },
    )

    it("keeps request-bound.ts's step list in sync with the steps of every module that read the request", async () => {
      const bound = await bootPlaygroundModelWith(
        [...featureOrder],
        'kestrel-web-boot-request-bound-',
        { migrations: [], mode: 'check' },
        (kestrel) =>
          Object.fromEntries(
            kestrel.describe().steps.flatMap((step) => {
              const read = step.description.reads.find((path) =>
                REQUEST_BOUND_READS.has(path.replace(/\?$/, '').split('.', 1)[0] ?? path),
              )
              return read === undefined ? [] : [[step.name, read]]
            }),
          ),
      )
      expect(Object.fromEntries(REQUEST_BOUND_STEPS)).toEqual(bound)
    })

    it("keeps request-bound.ts's list of the steps that write a route parameter in sync with the steps of every module", async () => {
      const writing = await bootPlaygroundModelWith(
        [...featureOrder],
        'kestrel-web-boot-param-writes-',
        { migrations: [], mode: 'check' },
        (kestrel) =>
          Object.fromEntries(
            kestrel.describe().steps.flatMap((step) => {
              const written = step.description.writes.filter((path) => path.startsWith('params.'))
              return written.length === 0 ? [] : [[step.name, written]]
            }),
          ),
      )
      expect(Object.fromEntries(PARAM_WRITING_STEPS)).toEqual(writing)
    })

    it("keeps compose.ts's and precondition.ts's content write patterns in step with the write steps content/default declares", async () => {
      const steps = await bootPlaygroundModelWith(
        [...featureOrder],
        'kestrel-web-boot-content-writes-',
        { migrations: [], mode: 'check' },
        (kestrel) => kestrel.describe().steps.filter((step) => step.module === 'content/default'),
      )
      const writes = steps
        .filter((step) => step.description.effect === 'write')
        .map((step) => step.name.replace(/^content\./, ''))
        .sort()
      const guarded = writes.filter((name) => CONTENT_WRITE_STEP.test(`content.${name}:docs`))
      expect(guarded, 'the write steps the override guard protects').toEqual(GUARDED_CONTENT_WRITES)
      expect(
        writes,
        'a content/default write step that is neither guarded nor listed as unguarded: classify it in CONTENT_WRITE_STEP or UNGUARDED_CONTENT_WRITES',
      ).toEqual([...GUARDED_CONTENT_WRITES, ...UNGUARDED_CONTENT_WRITES].sort())
      const preconditioned = writes.filter((name) => GUARDED_WRITE.test(`content.${name}:docs`))
      expect(preconditioned, 'the write steps that can require expectedUpdatedAt, matched by precondition.ts').toEqual(
        PRECONDITION_CONTENT_WRITES,
      )
      const reads = steps.filter((step) => step.description.effect !== 'write').map((step) => step.name)
      expect(
        reads.filter((name) => CONTENT_WRITE_STEP.test(`${name}:docs`)),
        'a step that only reads must not match the write pattern',
      ).toEqual([])
      expect(
        reads.filter((name) => GUARDED_WRITE.test(`content.${name}:docs`)),
        'a step that only reads must not match the precondition pattern',
      ).toEqual([])
    })

    it('refuses to boot the default feature set with an empty anonymous role, naming the missing media.read permission', async () => {
      const { DEFAULT_FEATURES } = await import('../../../packages/create-kestrel/src/features.mjs')
      const { contentModel, contentTypes } = await import('../../../playground/shared/model')
      const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
      const { default: fieldTypes } = await import('../../../playground/shared/field-types')
      const features = asFeatures(DEFAULT_FEATURES)
      const negativeRoot = tempDir('kestrel-web-boot-no-anonymous-media-')

      try {
        const modules = presetModuleConfig({
          dataDir: negativeRoot,
          blobstore: {
            use: '@michaelthielemann/kestrel-blobstore-filesystem',
            config: { root: resolve(negativeRoot, 'blobs') },
          },
          model: contentModel,
          features,
          ...replicationFor(features),
          collectionsUi,
          fieldTypes,
          roles: { roles: { admin: ['*'] }, anonymous: [] },
          bootstrap: {
            username: 'admin',
            passwordHash:
              'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
          },
        })
        const preset = definePreset({ modules, features, collections: contentTypes, collectionsUi, fieldTypes })
        const config = defineConfig({ modules, triggers: preset.triggers, http: null })
        const bootedModules = presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights })

        await expect(
          boot({
            config: { ...config, http: null },
            modules: bootedModules,
            pipelines: preset.pipelines,
            logger: collectingLogger(),
          }),
        ).rejects.toThrow(/anonymous callers lack "media\.read"/)
      } finally {
        rmSync(negativeRoot, { recursive: true, force: true })
      }
    })
  })

  describe("persistence-sqlite's acquireTimeoutMs is derived from busyTimeoutMs", () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-acquire-timeout-')
      process.env.KESTREL_APP_ROOT = appRoot
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      rmSync(appRoot, { recursive: true, force: true })
    })

    async function bootWithBusyTimeoutMs(busyTimeoutMs?: number) {
      const collections = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } }
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs') },
        },
        model: { types: collections },
        features: [],
        roles: { roles: { admin: ['*'] }, anonymous: [] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
        ...(busyTimeoutMs === undefined
          ? {}
          : { overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { busyTimeoutMs } } }),
      })
      const preset = definePreset({ modules, features: [], collections })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const bootedModules = presetModules(config.modules)
      return boot({ config: { ...config, http: null }, modules: bootedModules, pipelines: preset.pipelines })
    }

    it("boots with the preset's persistence-sqlite config, which no longer sets acquireTimeoutMs", async () => {
      const kestrel = await bootWithBusyTimeoutMs()
      try {
        await kestrel.start()
      } finally {
        await kestrel.stop()
      }
    })

    it('boots when a consumer raises busyTimeoutMs through overrides, since acquireTimeoutMs is derived from it', async () => {
      const kestrel = await bootWithBusyTimeoutMs(20000)
      try {
        await kestrel.start()
      } finally {
        await kestrel.stop()
      }
    })
  })

  describe('atomic group: a forced failure inside the group leaves nothing stored', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-atomic-')
      process.env.KESTREL_APP_ROOT = appRoot
      process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
        new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
      )
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      delete process.env.KESTREL_BLOCK_SCHEMA
      rmSync(appRoot, { recursive: true, force: true })
    })

    function referencesDefaultWithFailingIndex(): ModuleDefinition {
      return {
        ...referencesDefault,
        steps: (instance: unknown) => {
          const real = referencesDefault.steps!(instance)
          return {
            ...real,
            index: stepFactory(
              (_type: string) => () =>
                Promise.resolve(err(failure('TRANSIENT', 'forced failure for the atomic-group acceptance test'))),
            ),
          }
        },
      }
    }

    it('a forced failure in references.index inside createPage stores no page, no revision, no index row and no queue row', async () => {
      const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
      const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
      const { default: fieldTypes } = await import('../../../playground/shared/field-types')
      const dataDir = appRoot
      const eventsQueueFeatures = [...features, 'eventsQueue'] as const

      const moduleConfig = presetModuleConfig({
        dataDir,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(dataDir, 'blobs') },
        },
        model: contentModel,
        features: eventsQueueFeatures,
        ...replicationFor(eventsQueueFeatures),
        collectionsUi,
        fieldTypes,
        audit: { retentionDays: 365 },
        roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
      })
      const preset = definePreset({
        modules: moduleConfig,
        features: eventsQueueFeatures,
        collections: contentTypes,
        collectionsUi,
        fieldTypes,
      })
      const config = defineConfig({ modules: moduleConfig, triggers: preset.triggers, http: null })
      const bootedModules = presetModules(config.modules, {
        '@michaelthielemann/kestrel-insights': insights,
        '@michaelthielemann/kestrel-references-default': referencesDefaultWithFailingIndex(),
      })
      const logger = collectingLogger()

      const kestrel = await boot(
        servedInput({ config: { ...config, http: null }, modules: bootedModules, pipelines: preset.pipelines, logger }),
      )

      try {
        await kestrel.start()

        const login = await kestrel.run('login', {
          trigger: { kind: 'http', name: 'POST /login' },
          body: { username: 'admin', password: 'change-me' },
        })
        expect(login.status).toBe(200)
        const token =
          login.result && typeof login.result === 'object' && 'token' in login.result
            ? String(login.result.token)
            : undefined
        if (token === undefined) throw new Error('expected the login run to produce a token')

        const create = await kestrel.run('createPage', {
          trigger: { kind: 'http', name: 'POST /pages' },
          headers: { authorization: `Bearer ${token}` },
          body: {
            locale: 'de',
            slug: 'atomic-acceptance',
            title: 'Atomic acceptance',
            status: 'draft',
            body: [],
            accent: '#123456',
          },
        })

        expect(create.status).toBe(503)
        expect(create.code).toBe('TRANSIENT')
        expect(create.step).toBe('references.index:pages')

        const persistence = kestrel.contracts.find(PERSISTENCE)
        if (persistence === undefined) throw new Error('expected the booted instance to provide persistence@2')

        const pages = await persistence.findMany('pages', {}, { withTotal: true })
        if (!isOk(pages)) throw new Error('expected the pages query to succeed')
        expect(pages.value.total).toBe(0)

        const revisions = await persistence.findMany('revisions_heads', { collection: 'pages' }, { withTotal: true })
        if (!isOk(revisions)) throw new Error('expected the revisions_heads query to succeed')
        expect(revisions.value.total).toBe(0)

        const referencesIndex = await persistence.findMany(
          'references_index',
          { fromType: 'pages' },
          { withTotal: true },
        )
        if (!isOk(referencesIndex)) throw new Error('expected the references_index query to succeed')
        expect(referencesIndex.value.total).toBe(0)

        const queue = await persistence.findMany('events_queue', { name: 'page.created' }, { withTotal: true })
        if (!isOk(queue)) throw new Error('expected the events_queue query to succeed')
        expect(queue.value.total).toBe(0)
      } finally {
        await kestrel.stop()
      }
    })
  })

  describe('module setup order: a custom module that requires persistence while replication must run before it', () => {
    function fakeBlobstoreRequiringPersistence(): ModuleDefinition {
      return defineModule({
        name: 'blobstore/fake',
        provides: [BLOBSTORE],
        requires: [PERSISTENCE],
        configSchema: referencesDefault.configSchema,
        setup(): Promise<never> {
          return Promise.reject(new Error('blobstore/fake: setup must not run once sortModules finds the cycle first'))
        },
      })
    }

    it('fails boot with a KestrelBootError naming the cycle through replication, the custom blobstore and persistence', async () => {
      const config = defineConfig({
        modules: [
          { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
          { use: '@michaelthielemann/kestrel-persistence-sqlite', config: {} },
          { use: 'kestrel-blobstore-fake', config: {} },
        ],
        triggers: [],
        http: null,
      })
      const modules = {
        '@michaelthielemann/kestrel-replication-sqlite': replicationSqlite,
        '@michaelthielemann/kestrel-persistence-sqlite': persistenceSqlite,
        'kestrel-blobstore-fake': fakeBlobstoreRequiringPersistence(),
      }

      await expect(boot({ config, modules, pipelines: [], logger: collectingLogger() })).rejects.toThrow(
        KestrelBootError,
      )
      await expect(boot({ config, modules, pipelines: [], logger: collectingLogger() })).rejects.toThrow(
        /dependency cycle: replication\/sqlite -> blobstore\/fake -> persistence\/sqlite -> replication\/sqlite/,
      )
    })
  })

  describe('the field step and the field grants', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-field-grants-')
      process.env.KESTREL_APP_ROOT = appRoot
      process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
        new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
      )
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      delete process.env.KESTREL_BLOCK_SCHEMA
      rmSync(appRoot, { recursive: true, force: true })
    })

    async function bootPlayground(options: {
      overrides?: Record<string, readonly string[]>
      anonymousFields?: Record<string, string[]>
    }): Promise<void> {
      const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
      const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
      const { default: fieldTypes } = await import('../../../playground/shared/field-types')
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs') },
        },
        model: contentModel,
        features,
        ...replicationFor(features),
        collectionsUi,
        fieldTypes,
        audit: { retentionDays: 365 },
        roles: {
          roles: { admin: ['*'] },
          anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'],
          ...(options.anonymousFields === undefined ? {} : { anonymousFields: options.anonymousFields }),
        },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
      })
      const preset = definePreset({
        modules,
        features,
        collections: contentTypes,
        collectionsUi,
        fieldTypes,
        ...(options.overrides === undefined ? {} : { overrides: options.overrides }),
      })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const kestrel = await boot(
        servedInput({
          config,
          modules: presetModules(config.modules, { '@michaelthielemann/kestrel-insights': insights }),
          pipelines: preset.pipelines,
          logger: collectingLogger(),
        }),
      )
      await kestrel.stop()
    }

    it('refuses an override of a public read that drops the field step, naming the pipeline', async () => {
      const boot = bootPlayground({
        overrides: { getMedia: ['authn.identifyUser', 'authz.require:media.read', 'media.get', 'images.attach'] },
      })
      await expect(boot).rejects.toThrow(KestrelBootError)
      await expect(boot).rejects.toThrow(
        'pipeline "getMedia" answers anonymous callers but does not end with authz.fields:<resource>?shape=item',
      )
    })

    it('refuses a grant naming a field no public read declares, naming the grant and the field', async () => {
      const boot = bootPlayground({ anonymousFields: { media: ['id', 'path', 'folderr'] } })
      await expect(boot).rejects.toThrow(KestrelBootError)
      await expect(boot).rejects.toThrow(
        'anonymousFields.media names "folderr", which no pipeline ending with authz.fields:media declares',
      )
    })

    it('boots a model without locales and without images whose collections anonymous callers read, and answers them only the granted fields', async () => {
      const types = {
        settings: { kind: 'single', fields: { title: { type: 'text' } } },
        redirects: { kind: 'single', fields: { rules: { type: 'json' } } },
        pages: {
          kind: 'multi',
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            body: { type: 'json' },
            status: { type: 'enum', options: ['draft', 'published'] },
          },
        },
        news: {
          kind: 'multi',
          fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'published'] } },
        },
        profile: { kind: 'single', fields: { bio: { type: 'text' } } },
      } as const
      const features = asFeatures(['redirects'])
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs-plain') },
        },
        model: { types },
        features,
        ...replicationFor(features),
        roles: {
          roles: { admin: ['*'] },
          anonymous: [
            'pages.read',
            'blog.read',
            'settings.read',
            'media.read',
            'news.read',
            'profile.read',
            'redirects.read',
          ],
        },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
        overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { file: ':memory:' } },
      })
      const preset = definePreset({ modules, features, collections: types })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const kestrel = await boot({
        config,
        modules: presetModules(config.modules),
        pipelines: preset.pipelines,
        logger: collectingLogger(),
      })
      try {
        await kestrel.start()
        const login = await kestrel.run('login', {
          trigger: { kind: 'http', name: 'POST /login' },
          body: { username: 'admin', password: 'change-me' },
        })
        const token =
          login.result !== undefined && typeof login.result === 'object' && 'token' in login.result
            ? String(login.result.token)
            : ''
        const created = await kestrel.run('createNews', {
          trigger: { kind: 'http', name: 'POST /news' },
          headers: { authorization: `Bearer ${token}` },
          body: { title: 'Hello', status: 'published' },
        })
        expect(created.status).toBe(200)
        const anonymous = await kestrel.run('listNews', { trigger: { kind: 'http', name: 'GET /news' } })
        expect(anonymous.status).toBe(200)
        expect(anonymous.result).toEqual({
          items: [expect.objectContaining({ title: 'Hello', status: 'published' })],
          total: 1,
        })
        const items: unknown =
          anonymous.result !== undefined && typeof anonymous.result === 'object' && 'items' in anonymous.result
            ? anonymous.result.items
            : undefined
        const first: unknown = Array.isArray(items) ? items[0] : undefined
        expect(typeof first === 'object' && first !== null ? Object.keys(first).sort() : []).toEqual([
          'id',
          'status',
          'title',
        ])
      } finally {
        await kestrel.stop()
      }
    })

    it('stores the HTML of a richtext field other than body sanitized, in a multi and in a single collection', async () => {
      const types = {
        settings: { kind: 'single', fields: { title: { type: 'text' } } },
        pages: {
          kind: 'multi',
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            body: { type: 'json' },
            status: { type: 'enum', options: ['draft', 'published'] },
          },
        },
        talks: { kind: 'multi', fields: { title: { type: 'text' }, description: { type: 'richtext' } } },
        banner: { kind: 'single', fields: { message: { type: 'richtext' } } },
      } as const
      const features = asFeatures([])
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs-html') },
        },
        model: { types },
        features,
        ...replicationFor(features),
        roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'settings.read', 'media.read'] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
        overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { file: ':memory:' } },
      })
      const preset = definePreset({ modules, features, collections: types })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const kestrel = await boot({
        config,
        modules: presetModules(config.modules),
        pipelines: preset.pipelines,
        logger: collectingLogger(),
      })
      const dirty = '<p>Hello <strong>there</strong><img src=x onerror="alert(1)"><script>alert(2)</script></p>'
      try {
        await kestrel.start()
        const login = await kestrel.run('login', {
          trigger: { kind: 'http', name: 'POST /login' },
          body: { username: 'admin', password: 'change-me' },
        })
        const token =
          login.result !== undefined && typeof login.result === 'object' && 'token' in login.result
            ? String(login.result.token)
            : ''
        const headers = { authorization: `Bearer ${token}` }
        const created = await kestrel.run('createTalks', {
          trigger: { kind: 'http', name: 'POST /talks' },
          headers,
          body: { title: 'Opening', description: dirty },
        })
        expect(created.status).toBe(200)
        expect(created.result).toMatchObject({ description: '<p>Hello <strong>there</strong><img src="x" /></p>' })
        const set = await kestrel.run('setBanner', {
          trigger: { kind: 'http', name: 'PUT /banner' },
          headers,
          query: { expectedUpdatedAt: '0' },
          body: { message: dirty },
        })
        expect(set.status).toBe(200)
        expect(set.result).toMatchObject({ message: '<p>Hello <strong>there</strong><img src="x" /></p>' })
      } finally {
        await kestrel.stop()
      }
    })

    describe('a resource whose every read is excluded or kept private', () => {
      const types = {
        settings: { kind: 'single', fields: { title: { type: 'text' } } },
        redirects: { kind: 'single', fields: { rules: { type: 'json' } } },
        pages: {
          kind: 'multi',
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            body: { type: 'json' },
            status: { type: 'enum', options: ['draft', 'published'] },
          },
        },
        news: {
          kind: 'multi',
          fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'published'] } },
        },
      } as const
      const privateNews = {
        listNews: ['authn.requireUser', 'authz.requireRole', 'authz.require:news.read', 'content.list:news'],
        readNews: ['authn.requireUser', 'authz.requireRole', 'authz.require:news.read', 'content.get:news'],
      } as const
      const publicReads = ['pages.read', 'blog.read', 'settings.read', 'media.read']

      type Changes = PresetPipelineChanges<typeof types>

      function modulesFor(anonymous: string[], pipelines: Changes) {
        return presetModuleConfig({
          dataDir: appRoot,
          blobstore: {
            use: '@michaelthielemann/kestrel-blobstore-filesystem',
            config: { root: resolve(appRoot, 'blobs-private') },
          },
          model: { types },
          features: asFeatures(['redirects']),
          roles: { roles: { admin: ['*'], editor: ['news.*'] }, anonymous },
          bootstrap: {
            username: 'admin',
            passwordHash:
              'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
          },
          overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { file: ':memory:' } },
          pipelines,
        })
      }

      async function bootComposed(modules: ReturnType<typeof modulesFor>, changes: Changes): Promise<void> {
        const composed = definePreset({ modules, features: asFeatures(['redirects']), collections: types, ...changes })
        const config = defineConfig({ modules, triggers: composed.triggers, http: null })
        const kestrel = await bootWithAdminBootstrapCheck({
          config,
          modules: presetModules(config.modules),
          pipelines: composed.pipelines,
          logger: collectingLogger(),
        }).catch((err: unknown) => {
          throw withFieldGrantHint(err)
        })
        await kestrel.stop()
      }

      function bootPlain(anonymous: string[], changes: Changes): Promise<void> {
        return bootComposed(modulesFor(anonymous, changes), changes)
      }

      it('boots with news reads overridden behind a session, while news.read is not anonymous', async () => {
        await expect(bootPlain(publicReads, { overrides: privateNews })).resolves.toBeUndefined()
      })

      it('boots with the news reads excluded, whether or not news.read is anonymous', async () => {
        await expect(bootPlain(publicReads, { exclude: ['listNews', 'readNews'] })).resolves.toBeUndefined()
        await expect(
          bootPlain([...publicReads, 'news.read'], { exclude: ['listNews', 'readNews'] }),
        ).resolves.toBeUndefined()
      })

      it('boots with getRedirects excluded under the redirects feature, whether or not redirects.read is anonymous', async () => {
        await expect(bootPlain(publicReads, { exclude: ['getRedirects'] })).resolves.toBeUndefined()
        await expect(
          bootPlain([...publicReads, 'redirects.read'], { exclude: ['getRedirects'] }),
        ).resolves.toBeUndefined()
      })

      it('boots with every media file route excluded', async () => {
        await expect(bootPlain(publicReads, { exclude: ['downloadMedia', 'serveMediaFile'] })).resolves.toBeUndefined()
      })

      it('boots when the module list is cloned before definePreset runs', async () => {
        const changes: Changes = { exclude: ['listNews', 'readNews'] }
        await expect(
          bootComposed(structuredClone(modulesFor([...publicReads, 'news.read'], changes)), changes),
        ).resolves.toBeUndefined()
      })

      it('boots the real preset after a draft preset composed from the same module list, in either order', async () => {
        const modules = modulesFor([...publicReads, 'news.read'], {})
        definePreset({
          modules,
          features: asFeatures(['redirects']),
          collections: types,
          exclude: ['listNews', 'readNews'],
        })
        await expect(bootComposed(modules, {})).resolves.toBeUndefined()
        definePreset({
          modules,
          features: asFeatures(['redirects']),
          collections: types,
          exclude: ['listNews', 'readNews'],
        })
        await expect(bootComposed(modules, {})).resolves.toBeUndefined()
      })

      it('refuses to boot when presetModuleConfig was not given the exclude definePreset was, naming the resource and the fix', async () => {
        const modules = modulesFor(publicReads, {})
        const boot = bootComposed(modules, { exclude: ['downloadMedia', 'serveMediaFile'] })
        await expect(boot).rejects.toThrow(
          'anonymousFields grants fields of "mediaFile", but no pipeline ends with authz.fields:mediaFile',
        )
        await expect(bootComposed(modules, { exclude: ['downloadMedia', 'serveMediaFile'] })).rejects.toThrow(
          'pass the same exclude and overrides to presetModuleConfig({ pipelines }) and definePreset()',
        )
      })

      it('still refuses a news read anonymous callers reach that an override leaves without the cut', async () => {
        const overrides = { listNews: ['authn.identifyUser', 'authz.require:news.read', 'content.list:news'] }
        await expect(bootPlain([...publicReads, 'news.read'], { overrides })).rejects.toThrow(
          'pipeline "listNews" answers anonymous callers but does not end with authz.fields:<resource>?shape=list',
        )
      })
    })

    it('boots the playground with the grants the preset derives', async () => {
      await expect(bootPlayground({})).resolves.toBeUndefined()
    })
  })

  it('rejects boot with a KestrelBootError naming a mistyped step', async () => {
    const config = defineConfig({ modules: [], triggers: [], http: null })
    const pipelines = [definePipeline({ name: 'broken', steps: ['totally.not.a.step'] })]

    await expect(boot({ config, modules: {}, pipelines, logger: collectingLogger() })).rejects.toThrow(KestrelBootError)
    await expect(boot({ config, modules: {}, pipelines, logger: collectingLogger() })).rejects.toThrow(
      /totally\.not\.a\.step/,
    )
  })

  describe('steps a preset patch adds', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-patches-')
      process.env.KESTREL_APP_ROOT = appRoot
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      rmSync(appRoot, { recursive: true, force: true })
    })

    async function bootPatched(
      patch: { pipeline: 'getUser'; steps: string[]; at: 'end' },
      layer: boolean,
    ): Promise<void> {
      const types = {
        settings: { kind: 'single', fields: { title: { type: 'text' } } },
        pages: {
          kind: 'multi',
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            status: { type: 'enum', options: ['draft', 'published'] },
          },
        },
      } as const
      const features = asFeatures(['ratelimit'])
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs-patches') },
        },
        model: { types },
        features,
        roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'settings.read'] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
        overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { file: ':memory:' } },
      })
      const preset = definePreset({
        modules,
        features,
        collections: types,
        patches: [{ ...patch, steps: patch.steps.map((step) => boundaryCast<PresetStep>(step, 'json')) }],
      })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const definitions = presetModules(config.modules)
      const input = layer
        ? layerBootInput({
            config,
            modules: definitions,
            pipelines: preset.pipelines,
            bundledSchemas: { mode: 'none', schemas: {} },
          })
        : { config, modules: definitions, pipelines: preset.pipelines }
      const kestrel = await boot({ ...input, logger: collectingLogger() })
      await kestrel.stop()
    }

    it('refuses a validate.check: step for a key the validator has no schema for', async () => {
      await expect(
        bootPatched({ pipeline: 'getUser', steps: ['validate.check:pages.unknown'], at: 'end' }, true),
      ).rejects.toThrow(/pages\.unknown/)
    })

    it('refuses a ratelimit.check: step for a bucket the rate limit module does not configure', async () => {
      await expect(
        bootPatched({ pipeline: 'getUser', steps: ['ratelimit.check:newBucket'], at: 'end' }, false),
      ).rejects.toThrow(/newBucket/)
    })

    it('refuses a ratelimit.check: step for a new bucket in a layer project too', async () => {
      await expect(
        bootPatched({ pipeline: 'getUser', steps: ['ratelimit.check:newBucket'], at: 'end' }, true),
      ).rejects.toThrow(/unknown bucket "newBucket"/)
    })
  })

  describe('config origin in the booted manifest', () => {
    let appRoot: string

    beforeAll(() => {
      appRoot = tempDir('kestrel-web-boot-config-origin-')
      process.env.KESTREL_APP_ROOT = appRoot
    })

    afterAll(() => {
      delete process.env.KESTREL_APP_ROOT
      rmSync(appRoot, { recursive: true, force: true })
    })

    it('reports a value the preset computed as default with source "preset", and a consumer override of another preset value as set', async () => {
      const types = {
        settings: { kind: 'single', fields: { title: { type: 'text' } } },
        pages: {
          kind: 'multi',
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            status: { type: 'enum', options: ['draft', 'published'] },
          },
        },
      } as const
      const features = asFeatures(['ratelimit'])
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs-config-origin') },
        },
        model: { types },
        features,
        ...replicationFor(features),
        roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'settings.read'] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
        overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { busyTimeoutMs: 20000 } },
      })
      const preset = definePreset({ modules, features, collections: types })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const kestrel = await boot({
        config,
        modules: presetModules(config.modules),
        pipelines: preset.pipelines,
        logger: collectingLogger(),
      })
      try {
        const manifest = kestrel.describe()
        const persistence = manifest.modules.find((m) => m.use === '@michaelthielemann/kestrel-persistence-sqlite')
        const file = persistence?.config.variables.find((v) => v.path === 'file')
        expect(file?.status).toBe('default')
        expect(file?.source).toBe('preset')

        const busyTimeoutMs = persistence?.config.variables.find((v) => v.path === 'busyTimeoutMs')
        expect(busyTimeoutMs?.status).toBe('set')
        expect(busyTimeoutMs?.source).toBeUndefined()
      } finally {
        await kestrel.stop()
      }
    })

    it('reports a value the consumer passed to a builder option as set', async () => {
      const types = {
        settings: { kind: 'single', fields: { title: { type: 'text' } } },
        pages: {
          kind: 'multi',
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            status: { type: 'enum', options: ['draft', 'published'] },
          },
        },
      } as const
      const features = asFeatures(['audit'])
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs-builder-option') },
        },
        model: { types },
        features,
        ...replicationFor(features),
        roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'settings.read'] },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
        audit: { retentionDays: 90 },
        session: { minPasswordLength: 16 },
      })
      const preset = definePreset({ modules, features, collections: types })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      const kestrel = await boot({
        config,
        modules: presetModules(config.modules),
        pipelines: preset.pipelines,
        logger: collectingLogger(),
      })
      try {
        const manifest = kestrel.describe()
        const variable = (use: string, path: string) =>
          manifest.modules.find((m) => m.use === use)?.config.variables.find((v) => v.path === path)
        expect(variable('@michaelthielemann/kestrel-audit-persistence', 'retentionDays')).toMatchObject({
          status: 'set',
          value: 90,
        })
        expect(variable('@michaelthielemann/kestrel-audit-persistence', 'retentionDays')?.source).toBeUndefined()
        expect(variable('@michaelthielemann/kestrel-authn-multi', 'minPasswordLength')).toMatchObject({
          status: 'set',
          value: 16,
        })
        expect(variable('@michaelthielemann/kestrel-authn-multi', 'sessionTtlSeconds')).toMatchObject({
          status: 'default',
          source: 'preset',
        })
      } finally {
        await kestrel.stop()
      }
    })
  })
})
