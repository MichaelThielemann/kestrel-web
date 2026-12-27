import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boot, defineConfig, effectiveModuleConfig, localStartRequested, type Logger } from '@michaelthielemann/kestrel'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature } from '#kestrel/pipelines'
import { adminPasswordHash, envBlobstore, envReplication, kestrelDataDir, type BlobstoreModuleEntry } from '../config'
import { layerOpsFacts } from '../upgrade/ops'
import { layerBootInput } from './utils/boot-input'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const FEATURES: readonly Feature[] = ['references', 'replication']
const SITE_ID_NAME = 'KESTREL_REPLICA_SITE_ID'

let work: string

beforeEach(() => {
  work = tempDir('kestrel-web-local-copy-')
  mkdirSync(join(work, 'project', 'shared'), { recursive: true })
  writeFileSync(
    join(work, 'project', 'shared', 'model.ts'),
    `export const features = ${JSON.stringify(FEATURES)} as const;\n`,
  )
  vi.stubEnv('KESTREL_APP_ROOT', work)
  vi.stubEnv(
    'KESTREL_BLOCK_SCHEMA',
    fileURLToPath(new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url)),
  )
  vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.org')
  vi.stubEnv(SITE_ID_NAME, undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(work, { recursive: true, force: true })
})

interface StartedProject {
  warnings: readonly unknown[]
  logged: string[]
  replica: unknown
}

async function startProject(blobstore?: BlobstoreModuleEntry): Promise<StartedProject> {
  const { contentModel, contentTypes } = await import('../../../playground/shared/model')
  const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
  const { default: fieldTypes } = await import('../../../playground/shared/field-types')
  const dataDir = kestrelDataDir()
  const modules = presetModuleConfig({
    dataDir,
    blobstore: blobstore ?? envBlobstore(dataDir),
    model: contentModel,
    features: FEATURES,
    replication: envReplication(),
    collectionsUi,
    fieldTypes,
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: adminPasswordHash() },
  })
  const preset = definePreset({ modules, features: FEATURES, collections: contentTypes, collectionsUi, fieldTypes })
  const config = defineConfig({ modules, triggers: preset.triggers, http: null })
  const logged: string[] = []
  const collect = (message: string): void => {
    logged.push(message)
  }
  const logger: Logger = { step: () => {}, info: () => {}, warn: collect, error: collect }
  const kestrel = await boot({
    ...layerBootInput({
      config: { ...config, http: null },
      modules: presetModules(config.modules),
      pipelines: preset.pipelines,
      bundledSchemas: { mode: 'none', schemas: {} },
    }),
    logger,
    localStart: localStartRequested(),
  })
  try {
    await kestrel.start()
    const replica = modules.find((entry) => entry.use === '@michaelthielemann/kestrel-replication-sqlite')
    return {
      warnings: kestrel.warnings,
      logged,
      replica: replica === undefined ? undefined : effectiveModuleConfig(replica),
    }
  } finally {
    await kestrel.stop()
  }
}

function stored(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((key) => statSync(join(root, key)).isFile())
    .map(
      (key) =>
        `${key} ${createHash('sha256')
          .update(readFileSync(join(root, key)))
          .digest('hex')}`,
    )
    .sort()
}

describe('a local start of a copy of a project that replicates', () => {
  it("boots in the environment of the update's local start and leaves the replica of the deployed site as it was", async () => {
    const deployed = { blobs: join(work, 'deployed-blobs'), database: join(work, 'deployed.db') }
    vi.stubEnv('KESTREL_BLOBSTORE', 'filesystem')
    vi.stubEnv('KESTREL_BLOBS_DIR', deployed.blobs)
    vi.stubEnv('KESTREL_DATABASE_FILE', deployed.database)
    vi.stubEnv(SITE_ID_NAME, 'production')
    vi.stubEnv('KESTREL_LOCAL_START', undefined)
    await startProject()
    const before = stored(deployed.blobs)

    const copy = { database: join(work, 'copy.db'), blobs: join(work, 'copy-blobs') }
    copyFileSync(deployed.database, copy.database)
    mkdirSync(copy.blobs)
    vi.stubEnv(SITE_ID_NAME, undefined)
    for (const [name, value] of Object.entries(layerOpsFacts(join(work, 'project')).localBootEnv ?? {}))
      vi.stubEnv(name, value)
    vi.stubEnv('KESTREL_DATABASE_FILE', copy.database)
    vi.stubEnv('KESTREL_BLOBS_DIR', copy.blobs)
    vi.stubEnv('KESTREL_LOCAL_START', '1')
    const { warnings, logged, replica } = await startProject()

    expect(warnings).toEqual([])
    expect(logged.filter((message) => message.includes('replication'))).toEqual([])
    expect(replica).toMatchObject({ siteId: 'local-start' })
    expect(before).not.toEqual([])
    expect(stored(deployed.blobs)).toEqual(before)
  }, 30000)

  it('leaves a store named in the config as it is, one whose replica carries no marker included', async () => {
    const root = join(work, 'shared-store')
    const store: BlobstoreModuleEntry = { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root } }
    const database = join(work, 'deployed.db')
    vi.stubEnv('KESTREL_DATABASE_FILE', database)
    vi.stubEnv(SITE_ID_NAME, 'production')
    vi.stubEnv('KESTREL_LOCAL_START', undefined)
    await startProject(store)
    const markers = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((key) =>
      key.endsWith('replica.json'),
    )
    expect(markers).toHaveLength(1)
    for (const marker of markers) rmSync(join(root, marker))
    const before = stored(root)

    const copy = join(work, 'copy.db')
    copyFileSync(database, copy)
    vi.stubEnv('KESTREL_DATABASE_FILE', copy)
    vi.stubEnv(SITE_ID_NAME, undefined)
    vi.stubEnv('KESTREL_LOCAL_START', '1')
    await startProject(store)

    expect(before).not.toEqual([])
    expect(stored(root)).toEqual(before)
  }, 30000)
})
