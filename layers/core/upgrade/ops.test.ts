import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpsFacts } from '@michaelthielemann/kestrel-upgrade/plugin'
import { envBlobstore, kestrelDataDir } from '../config'
import { DEVELOPMENT_ADMIN_PASSWORD_HASH, DEVELOPMENT_MFA_KEY } from '../config/development'
import { presetModuleConfig } from '../pipelines/config'
import { layerMigrationIdsOf } from './layerMigrationIds'
import { contentModel, features } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { layerOpsFacts } from './ops'
import { createLayerPlugin } from './plugin'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const ROOT = '/srv/example-site'
const PROCESS_SECRETS: Record<string, string> = {
  KESTREL_ADMIN_PASSWORD_HASH: 'scrypt$process$hash',
  KESTREL_MFA_KEY: 'ab'.repeat(32),
  KESTREL_DEVICE_KEY: 'cd'.repeat(32),
  KESTREL_S3_ACCESS_KEY_ID: 'process-key-id',
  KESTREL_S3_SECRET_ACCESS_KEY: 'process-secret-key',
}
const S3_ENV = {
  KESTREL_BLOBSTORE: 's3',
  KESTREL_S3_BUCKET: 'assets',
  KESTREL_S3_ENDPOINT: 'https://s3.example.test',
  KESTREL_S3_REGION: 'eu-central-1',
  KESTREL_S3_ACCESS_KEY_ID: 'map-key-id',
  KESTREL_S3_SECRET_ACCESS_KEY: 'map-secret-key',
}

function facts(): OpsFacts {
  return layerOpsFacts(ROOT)
}

beforeEach(() => {
  for (const [name, value] of Object.entries(PROCESS_SECRETS)) vi.stubEnv(name, value)
  vi.stubEnv('KESTREL_BLOBSTORE', 'filesystem')
  vi.stubEnv('KESTREL_DATA_DIR', '/from/process')
  vi.stubEnv('KESTREL_S3_BUCKET', 'from-process')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("the layer's operations facts", () => {
  it("are what the upgrade plugin's ops hook answers", async () => {
    const plugin = createLayerPlugin()
    expect(plugin.ops).toBeTypeOf('function')
    const answered = await plugin.ops?.(ROOT)
    const { contentMigrations, ...rest } = answered ?? {}
    expect(JSON.stringify(rest)).toBe(JSON.stringify(facts()))
    expect(contentMigrations ?? []).toEqual(await layerMigrationIdsOf(ROOT))
  })

  it('name the second-factor and device keys as the secrets the stored data depends on', () => {
    expect(facts().storedDataSecretEnvNames).toEqual(['KESTREL_MFA_KEY', 'KESTREL_DEVICE_KEY'])
    expect(facts().secretEnvNames).toEqual(expect.arrayContaining([...(facts().storedDataSecretEnvNames ?? [])]))
  })

  it('name every variable that holds a secret', () => {
    expect([...(facts().secretEnvNames ?? [])].sort()).toEqual(Object.keys(PROCESS_SECRETS).sort())
  })

  it("hold no value of this process's environment", () => {
    const written = JSON.stringify(facts())
    for (const value of [...Object.values(PROCESS_SECRETS), '/from/process', 'from-process'])
      expect(written).not.toContain(value)
  })

  it('start a local copy on loopback, on the filesystem store, with storage migrations checked and content migrations applied', () => {
    expect(facts().localBootEnv).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      NITRO_HOST: '127.0.0.1',
      KESTREL_BLOBSTORE: 'filesystem',
      KESTREL_STORAGE_MIGRATIONS: 'check',
      KESTREL_MIGRATIONS: 'apply',
      KESTREL_ROBOTS_POLICY: 'disallow',
      KESTREL_ADMIN_PASSWORD_HASH: DEVELOPMENT_ADMIN_PASSWORD_HASH,
      KESTREL_MFA_KEY: DEVELOPMENT_MFA_KEY,
    })
  })

  it('give a local copy only the public development stand-ins for variables that hold secrets', () => {
    const { localBootEnv = {}, secretEnvNames = [] } = facts()
    const standIns = Object.entries(localBootEnv).filter(([name]) => secretEnvNames.includes(name))
    expect(standIns).toEqual([
      ['KESTREL_ADMIN_PASSWORD_HASH', DEVELOPMENT_ADMIN_PASSWORD_HASH],
      ['KESTREL_MFA_KEY', DEVELOPMENT_MFA_KEY],
    ])
  })
})

const projects: string[] = []

function project(files: Record<string, string>): string {
  const root = tempDir('kestrel-ops-project-')
  projects.push(root)
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(resolve(root, file, '..'), { recursive: true })
    writeFileSync(join(root, file), source)
  }
  return root
}

afterAll(() => {
  for (const root of projects) rmSync(root, { recursive: true, force: true })
})

describe('the variables the release does not start without', () => {
  const replicating = 'export const features = ["references", "replication"] as const;\n'
  const config = (replication: string): string =>
    `export default presetModuleConfig({ features, replication: ${replication} });\n`
  const required = (files: Record<string, string>): string[] =>
    Object.keys(layerOpsFacts(project(files)).requiredEnv ?? {})

  it('include the replica site id for a replicating project that reads it from the environment', () => {
    expect(required({ 'shared/model.ts': replicating, 'kestrel.config.ts': config('envReplication()') })).toEqual([
      'KESTREL_REPLICA_SITE_ID',
    ])
    expect(
      layerOpsFacts(project({ 'shared/model.ts': replicating, 'kestrel.config.ts': config('envReplication()') }))
        .requiredEnv?.KESTREL_REPLICA_SITE_ID,
    ).toContain('one value per environment')
  })

  const list = (entryConfig: string, before = ''): string =>
    `${before}const modules = [{ use: "@michaelthielemann/kestrel-replication-sqlite", config: ${entryConfig} }];\nexport default defineConfig({ modules });\n`

  it.each([
    ['a call given process.env', config('envReplication(process.env)')],
    ['a spread in a hand-written replication entry', list('{ file, ...envReplication() }')],
    [
      'a variable passed by shorthand',
      'const replication = envReplication();\nexport default presetModuleConfig({ features, replication });\n',
    ],
    ['a quoted option key', 'export default presetModuleConfig({ features, "replication": envReplication() });\n'],
  ])('include the replica site id for %s', (_, kestrelConfig) => {
    expect(required({ 'shared/model.ts': replicating, 'kestrel.config.ts': kestrelConfig })).toEqual([
      'KESTREL_REPLICA_SITE_ID',
    ])
  })

  it.each([
    ['a site id written in the config', replicating, config('{ siteId: "example" }')],
    ['a config that passes no replication option', replicating, 'export default presetModuleConfig({ features });\n'],
    ['a call given a map of its own', replicating, config('envReplication({ KESTREL_REPLICA_SITE_ID: "site-a" })')],
    [
      'a call given a map with a fallback',
      replicating,
      config('envReplication({ KESTREL_REPLICA_SITE_ID: process.env.SITE ?? "site-a" })'),
    ],
    [
      'a site id that falls back to a written one',
      replicating,
      config('{ siteId: envReplication().siteId ?? "site-a" }'),
    ],
    ['a spread over a written site id', replicating, config('{ siteId: "site-a", ...envReplication() }')],
    [
      'a project without the replication feature',
      'export const features = ["references"] as const;\n',
      config('envReplication()'),
    ],
    [
      'features that cannot be read statically',
      'import { base } from "./base";\nexport const features = [...base, "replication"];\n',
      config('envReplication()'),
    ],
  ])('are none for %s', (_, model, kestrelConfig) => {
    expect(required({ 'shared/model.ts': model, 'kestrel.config.ts': kestrelConfig })).toEqual([])
  })
})

describe('the content migrations of the release', () => {
  const migration = (id: string): string =>
    `import { defineMigration } from "@michaelthielemann/kestrel-migrations-default/helpers";\n\nexport default defineMigration({ id: ${JSON.stringify(id)}, collection: "pages", up: () => null });\n`
  const features = 'export const features = ["references", "migrations"] as const;\n'

  it('are the ids of the migration files, in file name order, for a project whose features include migrations', () => {
    const root = project({
      'shared/model.ts': features,
      'migrations/2026-09-03-rename-apartments.ts': migration('2026-09-03-rename-apartments'),
      'migrations/2026-09-02-apartment-images.ts': migration('2026-09-02-apartment-images'),
    })
    expect(layerOpsFacts(root).contentMigrations).toEqual([
      '2026-09-02-apartment-images',
      '2026-09-03-rename-apartments',
    ])
  })

  it('take the id from a default export that is a plain object', () => {
    const root = project({
      'shared/model.ts': features,
      'migrations/one.ts': 'export default { id: "one", collection: "pages", up: () => null };\n',
    })
    expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
  })

  it('skip declaration files and tests', () => {
    const root = project({
      'shared/model.ts': features,
      'migrations/one.ts': migration('one'),
      'migrations/one.test.ts': migration('one-test'),
      'migrations/helpers.d.ts': 'export {};\n',
    })
    expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
  })

  it('come from the directory that kestrel.migrationsDir in nuxt.config.ts names', () => {
    const root = project({
      'shared/model.ts': features,
      'nuxt.config.ts': 'export default defineNuxtConfig({ kestrel: { migrationsDir: "app/migrations" } });\n',
      'app/migrations/moved.ts': migration('moved'),
      'migrations/ignored.ts': migration('ignored'),
    })
    expect(layerOpsFacts(root).contentMigrations).toEqual(['moved'])
  })

  it('are not named for a project whose features do not include migrations', () => {
    const root = project({
      'shared/model.ts': 'export const features = ["references"] as const;\n',
      'migrations/one.ts': migration('one'),
    })
    expect(layerOpsFacts(root)).not.toHaveProperty('contentMigrations')
  })

  it('are not named when the migrations directory is missing or empty', () => {
    expect(layerOpsFacts(project({ 'shared/model.ts': features }))).not.toHaveProperty('contentMigrations')
    expect(
      layerOpsFacts(project({ 'shared/model.ts': features, 'migrations/one.test.ts': migration('one') })),
    ).not.toHaveProperty('contentMigrations')
  })

  it('are not named for the playground', () => {
    expect(layerOpsFacts(resolve(import.meta.dirname, '../../../playground'))).not.toHaveProperty('contentMigrations')
  })

  describe('when the features cannot be read statically', () => {
    const one = migration('one')

    it('are named for features that spread an imported array', () => {
      const root = project({
        'shared/model.ts': 'import { base } from "./base";\nexport const features = [...base] as const;\n',
        'migrations/one.ts': one,
      })
      expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
    })

    it('are named for features that come from a function call', () => {
      const root = project({
        'shared/model.ts': 'export const features = defineFeatures(["migrations"]);\n',
        'migrations/one.ts': one,
      })
      expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
    })

    it('are named for a spread element of an array declared in the file next to an unresolved one', () => {
      const root = project({
        'shared/model.ts':
          'import { base } from "./base";\nconst more = ["images", ...base];\nexport const features = ["references", ...more];\n',
        'migrations/one.ts': one,
      })
      expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
    })

    it('are named when only kestrel.config.ts spreads an array from another file than the shared model', () => {
      const root = project({
        'shared/model.ts': 'export const features = ["references"] as const;\n',
        'kestrel.config.ts':
          'import { extra } from "./extra";\nconst features = [...extra, "delivery"];\nexport default { features };\n',
        'migrations/one.ts': one,
      })
      expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
    })

    it('are not named when there are no migration files', () => {
      const root = project({ 'shared/model.ts': 'export const features = defineFeatures(["migrations"]);\n' })
      expect(layerOpsFacts(root)).not.toHaveProperty('contentMigrations')
    })

    it("are refused, naming the file, when a migration's id is no string literal", () => {
      const root = project({
        'shared/model.ts': 'export const features = defineFeatures(["migrations"]);\n',
        'migrations/computed.ts':
          'const id = "computed";\nexport default { id, collection: "pages", up: () => null };\n',
      })
      expect(() => layerOpsFacts(root)).toThrow(
        'migrations/computed.ts: the id of the migration must be a string literal',
      )
    })

    it('stay unnamed for readable features without migrations, spreading the features of the shared model included', () => {
      const root = project({
        'shared/model.ts': 'export const features = ["references"] as const;\n',
        'kestrel.config.ts':
          'import { features as modelFeatures } from "./shared/model";\nconst features = [...modelFeatures, "delivery"] as const;\nexport default { features };\n',
        'migrations/one.ts': one,
      })
      expect(layerOpsFacts(root)).not.toHaveProperty('contentMigrations')
    })

    it('are named when kestrel.config.ts spreads another export of the shared model, which the hook does not read', () => {
      const root = project({
        'shared/model.ts':
          'export const baseFeatures = ["migrations"] as const;\nexport const features = ["references"] as const;\n',
        'kestrel.config.ts':
          'import { baseFeatures } from "./shared/model";\nconst features = [...baseFeatures, "delivery"] as const;\nexport default { features };\n',
        'migrations/one.ts': one,
      })
      expect(layerOpsFacts(root).contentMigrations).toEqual(['one'])
    })

    it('stay unnamed for a project that declares no features at all', () => {
      const root = project({ 'kestrel.config.ts': 'export default {};\n', 'migrations/one.ts': one })
      expect(layerOpsFacts(root)).not.toHaveProperty('contentMigrations')
    })
  })

  describe('the directory kestrel.migrationsDir names', () => {
    const features = 'export const features = ["migrations"] as const;\n'
    const nuxt = (value: string): string =>
      `export default defineNuxtConfig({ kestrel: { migrationsDir: ${value} } });\n`

    it('is read from a string literal, a template literal without substitution and either wrapped in a type assertion', () => {
      for (const value of [
        '"app/migrations"',
        '`app/migrations`',
        '"app/migrations" as const',
        '"app/migrations" satisfies string',
      ]) {
        const root = project({
          'shared/model.ts': features,
          'nuxt.config.ts': nuxt(value),
          'app/migrations/moved.ts': migration('moved'),
        })
        expect(layerOpsFacts(root).contentMigrations, value).toEqual(['moved'])
      }
    })

    it('is refused, naming nuxt.config.ts, when it is no literal', () => {
      for (const value of ['dir', '`${base}/migrations`', 'join("app", "migrations")']) {
        const root = project({
          'shared/model.ts': features,
          'nuxt.config.ts': `const dir = "app/migrations";\n${nuxt(value)}`,
          'app/migrations/moved.ts': migration('moved'),
        })
        expect(() => layerOpsFacts(root), value).toThrow(
          'nuxt.config.ts: kestrel.migrationsDir must be a string literal',
        )
      }
    })

    it('is not read when the features are readable and leave migrations out', () => {
      const root = project({
        'shared/model.ts': 'export const features = ["references"] as const;\n',
        'nuxt.config.ts': nuxt('dir'),
      })
      expect(layerOpsFacts(root)).not.toHaveProperty('contentMigrations')
    })
  })

  it("are refused, naming the file, when a migration's id is no string literal", () => {
    const root = project({
      'shared/model.ts': features,
      'migrations/computed.ts': 'const id = "computed";\nexport default { id, collection: "pages", up: () => null };\n',
    })
    expect(() => layerOpsFacts(root)).toThrow(
      'migrations/computed.ts: the id of the migration must be a string literal',
    )
  })
})

describe('the blob store a deployed environment selects', () => {
  it('is built from the given map, not from process.env', () => {
    expect(facts().blobstoreFromEnv?.(S3_ENV)).toEqual({
      use: '@michaelthielemann/kestrel-blobstore-s3',
      config: {
        bucket: 'assets',
        endpoint: 'https://s3.example.test',
        region: 'eu-central-1',
        accessKeyId: 'map-key-id',
        secretAccessKey: 'map-secret-key',
        forcePathStyle: true,
      },
    })
  })

  it('is the filesystem store under the data directory the map names, resolved against the project root', () => {
    expect(facts().blobstoreFromEnv?.({ KESTREL_BLOBSTORE: 'filesystem' })).toEqual({
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: resolve(ROOT, 'data', 'blobs') },
    })
    expect(facts().blobstoreFromEnv?.({ KESTREL_BLOBSTORE: 'filesystem', KESTREL_DATA_DIR: 'state' })).toEqual({
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: resolve(ROOT, 'state', 'blobs') },
    })
  })

  it('is the filesystem store at KESTREL_BLOBS_DIR when the map names one, resolved against the project root', () => {
    expect(facts().blobstoreFromEnv?.({ KESTREL_BLOBSTORE: 'filesystem', KESTREL_BLOBS_DIR: '/work/blobs' })).toEqual({
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: '/work/blobs' },
    })
    expect(facts().blobstoreFromEnv?.({ KESTREL_BLOBSTORE: 'filesystem', KESTREL_BLOBS_DIR: 'store' })).toEqual({
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: resolve(ROOT, 'store') },
    })
  })

  it('is none when the map selects no store, in production as elsewhere', () => {
    expect(facts().blobstoreFromEnv?.({})).toBeUndefined()
    expect(facts().blobstoreFromEnv?.({ NODE_ENV: 'production', KESTREL_BLOBSTORE: '' })).toBeUndefined()
    expect(facts().blobstoreFromEnv?.({ KESTREL_BLOBSTORE: 'memory' })).toBeUndefined()
  })

  it('refuses an s3 choice with a missing variable, naming the variable and no value', () => {
    const { KESTREL_S3_REGION: _region, ...incomplete } = S3_ENV
    expect(() => facts().blobstoreFromEnv?.(incomplete)).toThrow(
      'kestrel.config: KESTREL_S3_REGION must be set in this environment',
    )
  })
})

describe('the database file of a deployed environment', () => {
  it('lies in the data directory the map names, resolved against the project root', () => {
    expect(facts().databaseFile?.({})).toBe(resolve(ROOT, 'data', 'kestrel.db'))
    expect(facts().databaseFile?.({ KESTREL_DATA_DIR: '/var/lib/site' })).toBe('/var/lib/site/kestrel.db')
    expect(facts().databaseFile?.({ KESTREL_APP_ROOT: '/home/app' })).toBe('/home/app/data/kestrel.db')
    expect(facts().databaseFile?.({ KESTREL_DATA_DIR: 'state' })).toBe(resolve(ROOT, 'state', 'kestrel.db'))
  })

  it('is KESTREL_DATABASE_FILE when the map names one, resolved against the project root', () => {
    expect(facts().databaseFile?.({ KESTREL_DATA_DIR: '/var/lib/site', KESTREL_DATABASE_FILE: '/work/site.db' })).toBe(
      '/work/site.db',
    )
    expect(facts().databaseFile?.({ KESTREL_DATABASE_FILE: 'state/site.db' })).toBe(resolve(ROOT, 'state', 'site.db'))
  })
})

interface DocumentedUpdate {
  release: { dir: string }
  localBoot: { command: string[]; dir: string; env: Record<string, string>; readyPath: string }
}

function documentedUpdate(): DocumentedUpdate {
  const doc = readFileSync(resolve(import.meta.dirname, '../../../docs/consuming-kestrel-web.md'), 'utf8')
  const from = doc.indexOf('through `update.localBoot.env`')
  const block = /```json\n(.*?)\n```/s.exec(doc.slice(from))
  if (from < 0 || block?.[1] === undefined) throw new Error('docs/consuming-kestrel-web.md has no update block example')
  const parsed: unknown = JSON.parse(block[1])
  if (!isUpdateBlock(parsed))
    throw new Error('the update block example has no release.dir and localBoot with command, dir, env and readyPath')
  return parsed
}

function isUpdateBlock(value: unknown): value is DocumentedUpdate {
  if (typeof value !== 'object' || value === null) return false
  const release: unknown = Reflect.get(value, 'release')
  const boot: unknown = Reflect.get(value, 'localBoot')
  if (typeof release !== 'object' || release === null || typeof Reflect.get(release, 'dir') !== 'string') return false
  if (typeof boot !== 'object' || boot === null) return false
  const env: unknown = Reflect.get(boot, 'env')
  const command: unknown = Reflect.get(boot, 'command')
  return (
    typeof env === 'object' &&
    env !== null &&
    Object.values(env).every((entry) => typeof entry === 'string') &&
    Array.isArray(command) &&
    typeof Reflect.get(boot, 'dir') === 'string' &&
    typeof Reflect.get(boot, 'readyPath') === 'string'
  )
}

function documentedLocalBoot(): Record<string, string> {
  return documentedUpdate().localBoot.env
}

describe('a local start of a copy', () => {
  const places: Record<string, string> = {
    database: '/work/run/migrated.db',
    blobs: '/work/run/local-blobs',
    port: '4123',
    build: 'local-build',
  }
  const localBoot = documentedLocalBoot()

  function bootEnv(): Record<string, string> {
    const env: Record<string, string> = { ...facts().localBootEnv }
    for (const [name, value] of Object.entries(localBoot))
      env[name] = value.replace(/\{(database|blobs|port|build)\}/g, (_, place: string) => places[place] ?? '')
    return env
  }

  it('names the database copy and the blob directory the tooling hands it through KESTREL_DATABASE_FILE and KESTREL_BLOBS_DIR', () => {
    const env = bootEnv()
    expect(facts().databaseFile?.(env)).toBe('/work/run/migrated.db')
    expect(facts().blobstoreFromEnv?.(env)).toEqual({
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: '/work/run/local-blobs' },
    })
  })

  it("is answered on the layer's readiness route, from the output directory the build writes", () => {
    expect(documentedUpdate().localBoot.readyPath).toBe('/api/ready')
    expect(documentedUpdate().release.dir).toBe('.output')
    expect(documentedUpdate().localBoot.command).toEqual(['node', 'server/index.mjs'])
  })

  it('runs under a build id of its own, which NUXT_APP_BUILD_ID hands the started release', () => {
    expect(bootEnv().NUXT_APP_BUILD_ID).toBe('local-build')
  })

  it('is configured in the changelog as in the consuming guide', () => {
    const changelog = readFileSync(resolve(import.meta.dirname, '../../../CHANGELOG.md'), 'utf8').replace(/\s+/g, ' ')
    expect(changelog).toContain(
      `\`update.localBoot.env\`: \`${JSON.stringify(localBoot).replace(/":"/g, '": "').replace(/","/g, '", "').replace(/^\{/, '{ ').replace(/\}$/, ' }')}\``,
    )
  })

  it('opens that database copy and blob directory in the preset of the started release', () => {
    vi.unstubAllEnvs()
    for (const [name, value] of Object.entries(bootEnv())) vi.stubEnv(name, value)
    const dataDir = kestrelDataDir()
    const modules = presetModuleConfig({
      dataDir,
      blobstore: envBlobstore(dataDir),
      model: contentModel,
      features,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: DEVELOPMENT_ADMIN_PASSWORD_HASH },
    })
    const fileOf = (use: string): unknown => {
      const entry = modules.find((candidate) => candidate.use === use)
      const values = entry?.config ?? entry?.defaults?.values
      return typeof values === 'object' && values !== null
        ? Reflect.get(values, use.endsWith('filesystem') ? 'root' : 'file')
        : undefined
    }
    expect(fileOf('@michaelthielemann/kestrel-persistence-sqlite')).toBe('/work/run/migrated.db')
    expect(fileOf('@michaelthielemann/kestrel-blobstore-filesystem')).toBe('/work/run/local-blobs')
  })
})

describe('the tables that hold only instance state', () => {
  const record = (value: unknown): Record<string, unknown> =>
    typeof value === 'object' && value !== null ? { ...value } : {}
  const shipped = async (): Promise<string[]> => {
    const manifest: unknown = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'))
    const names = ['dependencies', 'peerDependencies']
      .flatMap((key) => Object.keys(record(record(manifest)[key])))
      .filter((name) => name.startsWith('@michaelthielemann/kestrel-'))
    const loaded = await Promise.all(
      names.map((name) => import(/* @vite-ignore */ name).then(record, () => record(undefined))),
    )
    return loaded.flatMap((module) =>
      Object.entries(module)
        .filter(([name]) => name.endsWith('_INSTANCE_STATE'))
        .flatMap(([, tables]) => Object.keys(record(tables))),
    )
  }

  it('are those of every shipped module that exports a list', async () => {
    const expected = await shipped()

    expect(expected).toContain('delivery_publish_status')
    expect([...(facts().instanceStateTables ?? [])].sort()).toEqual(expected.sort())
  })

  it('include those the project names, beside the shipped ones', () => {
    const root = project({
      'kestrel.config.ts': 'export const instanceStateTables = ["shop_cache", "content_model"];\n',
      'shared/model.ts': 'export const instanceStateTables = ["shop_index"] as const;\n',
    })

    const tables = layerOpsFacts(root).instanceStateTables ?? []

    expect(tables).toEqual(expect.arrayContaining(['shop_cache', 'shop_index', 'delivery_publish_status']))
    expect(new Set(tables).size).toBe(tables.length)
  })

  it.each([
    '// export const instanceStateTables = names();\n',
    'const instanceStateTables = ["shop_cache"];\n',
    'export function setup() {\n  const instanceStateTables = ["shop_cache"];\n  return instanceStateTables;\n}\n',
  ])('reads only an exported list: %s', (source) => {
    expect(layerOpsFacts(project({ 'kestrel.config.ts': source })).instanceStateTables).not.toContain('shop_cache')
  })

  it.each([
    'const instanceStateTables = ["shop_cache"];\nexport { instanceStateTables };\n',
    'export let instanceStateTables;\n',
    'export const instanceStateTables = names();\n',
    'export const instanceStateTables = [prefix + "cache"];\n',
  ])('stops on a list it cannot read: %s', (source) => {
    expect(() => layerOpsFacts(project({ 'kestrel.config.ts': source }))).toThrow(
      'kestrel.config.ts: instanceStateTables must be an array of string literals',
    )
  })
})
