import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { boot, defineConfig, silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { definePipeline } from '@michaelthielemann/kestrel/definePipeline'
import ratelimit from '@michaelthielemann/kestrel-ratelimit-memory'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import { withLayerBuckets } from '../pipelines/ratelimit-buckets'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'
const RATELIMIT = '@michaelthielemann/kestrel-ratelimit-memory'

let appRoot: string | undefined

afterEach(() => {
  if (appRoot !== undefined) rmSync(appRoot, { recursive: true, force: true })
  appRoot = undefined
})

const collections = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } }

const greet = definePipeline({
  name: 'greet',
  steps: ['ratelimit.check:greet', 'authn.requireUser', 'authz.requireRole', 'authz.require:settings.read'],
})

const layerBuckets = {
  login: { limit: 20, windowSeconds: 60 },
  loginAccount: {
    limit: 10,
    windowSeconds: 300,
    maxBlockSeconds: 900,
    key: 'username',
    field: 'username',
    counts: 'failures',
    knownDevices: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 },
  },
  passwordCheck: { limit: 5, windowSeconds: 300, maxBlockSeconds: 900, key: 'identity', counts: 'failures' },
}

async function bootWith(buckets: Record<string, unknown>) {
  appRoot = tempDir('kestrel-web-own-bucket-')
  const modules = presetModuleConfig({
    dataDir: appRoot,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(appRoot, 'blobs') } },
    model: { types: collections },
    features: ['ratelimit'],
    roles: { roles: { admin: ['*'] }, anonymous: ['settings.read'] },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    overrides: { [RATELIMIT]: { buckets } },
  })
  const preset = definePreset({ modules, features: ['ratelimit'], collections })
  const pipelines = [...preset.pipelines, greet]
  const config = defineConfig({
    modules,
    triggers: [...preset.triggers, { http: 'GET /greet', pipeline: 'greet' }],
    http: null,
  })
  const wired = withLayerBuckets(config.modules, pipelines)
  return boot({
    config: { ...config, modules: wired, http: null },
    modules: presetModules(wired),
    pipelines,
    logger: silentLogger,
  })
}

describe("a rate-limit bucket of your own next to the layer's buckets", () => {
  it("boots a pipeline that checks the bucket when the override repeats the layer's buckets and adds its own", async () => {
    const kestrel = await bootWith({ ...layerBuckets, greet: { limit: 30, windowSeconds: 60 } })
    await kestrel.stop()
  })

  it('refuses to boot when the pipeline checks a bucket the override does not define', async () => {
    await expect(bootWith({ ...layerBuckets })).rejects.toThrow(/unknown bucket "greet"/)
  })

  it('refuses to boot a loginAccount bucket written with limits only', async () => {
    await expect(
      bootWith({
        ...layerBuckets,
        loginAccount: { limit: 10, windowSeconds: 300 },
        greet: { limit: 30, windowSeconds: 60 },
      }),
    ).rejects.toThrow(/knownDevices, which only a username bucket can have/)
  })

  it('turns a passwordCheck bucket written with limits only into an address bucket that counts every request', () => {
    const parsed = boundaryCast<{ buckets: { passwordCheck: unknown } }>(
      ratelimit.configSchema.parse({ buckets: { passwordCheck: { limit: 5, windowSeconds: 300 } } }),
      'zod',
    )
    expect(parsed.buckets.passwordCheck).toMatchObject({ key: 'ip', counts: 'requests' })
  })
})
