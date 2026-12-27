import { describe, expect, it } from 'vitest'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { definePipeline } from '@michaelthielemann/kestrel/definePipeline'
import { presetModuleConfig, type PresetModuleConfigOptions } from '#kestrel/pipelines'
import { withLayerBuckets } from './ratelimit-buckets'

const RATELIMIT = '@michaelthielemann/kestrel-ratelimit-memory'
const AUTHN = '@michaelthielemann/kestrel-authn-multi'
const MFA = '@michaelthielemann/kestrel-mfa-totp'

const login = definePipeline({
  name: 'login',
  steps: [
    'ratelimit.check:login',
    'ratelimit.check:loginAccount',
    'authn.login',
    'mfa.check',
    'ratelimit.rememberDevice:loginAccount',
  ],
})

function ratelimitConfig(modules: { use: string; config?: unknown }[]): unknown {
  const entry = withLayerBuckets(modules, [login]).find((m) => m.use === RATELIMIT)
  return entry === undefined ? undefined : effectiveModuleConfig(entry)
}

describe('withLayerBuckets', () => {
  it('gives a written loginAccount without field the field the login reads', () => {
    const config = ratelimitConfig([
      { use: AUTHN, config: { identifier: 'email' } },
      {
        use: RATELIMIT,
        config: {
          buckets: {
            login: { limit: 5, windowSeconds: 60 },
            loginAccount: { limit: 10, windowSeconds: 300, key: 'username', counts: 'failures' },
          },
        },
      },
    ])
    expect(config).toMatchObject({
      buckets: {
        loginAccount: { field: 'email', knownDevices: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 } },
      },
    })
  })

  it('keeps a field that is written', () => {
    const config = ratelimitConfig([
      { use: AUTHN, config: { identifier: 'email' } },
      {
        use: RATELIMIT,
        config: {
          buckets: {
            loginAccount: { limit: 10, windowSeconds: 300, key: 'username', field: 'username', counts: 'failures' },
          },
        },
      },
    ])
    expect(config).toMatchObject({ buckets: { loginAccount: { field: 'username' } } })
  })

  it("signs device cookies with the second factor's keys when there is no device key", () => {
    const config = ratelimitConfig([
      { use: AUTHN, config: {} },
      { use: MFA, config: { secretKey: 'cd'.repeat(32), previousSecretKeys: ['ef'.repeat(32)] } },
      { use: RATELIMIT, config: { buckets: { login: { limit: 5, windowSeconds: 60 } } } },
    ])
    expect(config).toMatchObject({
      deviceCookies: { secretKey: 'cd'.repeat(32), previousSecretKeys: ['ef'.repeat(32)], secure: true },
    })
  })
})

const changePassword = definePipeline({
  name: 'changePassword',
  steps: ['authn.requireUser', 'ratelimit.check:passwordCheck'],
})

describe('withLayerBuckets with a bucket of your own in the override', () => {
  const OWN = { limit: 30, windowSeconds: 60 }
  const options = (
    ratelimit: PresetModuleConfigOptions['ratelimit'],
    overrides?: PresetModuleConfigOptions['overrides'],
  ): PresetModuleConfigOptions => ({
    dataDir: '/tmp/kestrel-web-bucket-test',
    blobstore: {
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: '/tmp/kestrel-web-bucket-test/blobs' },
    },
    model: { types: { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } } } },
    features: ['ratelimit' as const],
    roles: { roles: { admin: ['*'] }, anonymous: ['settings.read'] },
    bootstrap: { username: 'admin', passwordHash: 'x' },
    ...(ratelimit === undefined ? {} : { ratelimit }),
    ...(overrides === undefined ? {} : { overrides }),
  })
  const bucketsOf = (modules: { use: string; config?: unknown }[]): Record<string, unknown> => {
    const entry = withLayerBuckets(modules, [login, changePassword]).find((m) => m.use === RATELIMIT)
    const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
    return typeof config === 'object' &&
      config !== null &&
      'buckets' in config &&
      typeof config.buckets === 'object' &&
      config.buckets !== null
      ? { ...config.buckets }
      : {}
  }
  const { loginAccount, passwordCheck } = bucketsOf(
    presetModuleConfig(options({ login: { limit: 7, windowSeconds: 30 } })),
  )
  const repeated = { login: { limit: 7, windowSeconds: 30 }, loginAccount, passwordCheck }

  it("keeps the layer's buckets whole when the override repeats them, and adds its own", () => {
    const withOwn = presetModuleConfig(
      options({ login: { limit: 7, windowSeconds: 30 } }, { [RATELIMIT]: { buckets: { ...repeated, greet: OWN } } }),
    )
    const plain = presetModuleConfig(options({ login: { limit: 7, windowSeconds: 30 } }))
    expect(bucketsOf(withOwn)).toEqual({ ...bucketsOf(plain), greet: OWN })
  })

  it('drops the values of the ratelimit option for a layer bucket the override leaves out', () => {
    const modules = presetModuleConfig(
      options({ login: { limit: 7, windowSeconds: 30 } }, { [RATELIMIT]: { buckets: { greet: OWN } } }),
    )
    expect(bucketsOf(modules)).toEqual({
      greet: OWN,
      login: { limit: 20, windowSeconds: 60 },
      loginAccount: bucketsOf(presetModuleConfig(options(undefined))).loginAccount,
      passwordCheck: bucketsOf(presetModuleConfig(options(undefined))).passwordCheck,
    })
  })

  it("builds the layer's buckets with the written-out values of the guide when no option is set", () => {
    expect(bucketsOf(presetModuleConfig(options(undefined)))).toEqual({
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
    })
  })
})
