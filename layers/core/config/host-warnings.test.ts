import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { adminPasswordHash, deviceKeys, mfaKey } from './index'
import { definePreset, presetModuleConfig } from '../pipelines/index'
import type { PresetModuleConfigOptions, PresetOptions } from '../pipelines/index'
import { clearHostWarnings, collectedHostWarnings } from './host-warnings'

const BASE = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const options = (raw: unknown): PresetOptions => boundaryCast<PresetOptions>(raw, 'json')
const WITH_UNUSED_MODULE = options({
  modules: [...BASE, { use: '@michaelthielemann/kestrel-mfa-totp' }],
  features: [],
  unlimitedLogin: true,
})

const playground: PresetModuleConfigOptions = {
  dataDir: '/srv/data',
  blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/data/blobs' } },
  model: {
    locales: ['en'],
    defaultLocale: 'en',
    types: { settings: { kind: 'single', fields: { title: { type: 'text' } } } },
  },
  features: ['delivery', 'sanitizeSvg'],
  roles: { roles: { admin: ['*'] }, anonymous: [] },
  bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
}

beforeEach(() => {
  clearHostWarnings()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('what the preset has to say at boot', () => {
  it('is collected by definePreset(), with the check, the cause and the fix apart, and not printed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    definePreset(WITH_UNUSED_MODULE)
    definePreset(WITH_UNUSED_MODULE)
    expect(collectedHostWarnings()).toEqual([
      {
        check: 'preset/module-without-feature',
        message:
          'preset: module "@michaelthielemann/kestrel-mfa-totp" is configured but feature "mfa" is not enabled, so its pipelines and steps are not wired',
        hint: 'add "mfa" to features, or remove the module',
      },
    ])
    expect(warn).not.toHaveBeenCalled()
  })

  it('is all printed with its fix before definePreset() refuses a preset, what presetModuleConfig() said included, since no boot follows', () => {
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', '')
    vi.stubEnv('NODE_ENV', 'production')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    presetModuleConfig(playground)
    expect(() => definePreset(options({ ...WITH_UNUSED_MODULE, overrides: { nothing: [] } }))).toThrow(
      /override for unknown pipeline/,
    )
    expect(warn.mock.calls).toEqual([
      [
        expect.stringMatching(
          /NUXT_PUBLIC_SITE_URL is not set.*\n {2}hint: set NUXT_PUBLIC_SITE_URL to the public address of the site$/s,
        ),
      ],
      [expect.stringMatching(/robots\.policy is not set.*\n {2}hint: set robots\.policy or KESTREL_ROBOTS_POLICY$/s)],
      [expect.stringMatching(/KESTREL_DEVICE_KEY is not set.*\n {2}hint: set KESTREL_DEVICE_KEY$/s)],
      [
        expect.stringMatching(
          /module "@michaelthielemann\/kestrel-mfa-totp".*\n {2}hint: add "mfa" to features, or remove the module$/s,
        ),
      ],
    ])
  })

  it('is collected by presetModuleConfig(), once however often it runs', () => {
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', '')
    vi.stubEnv('KESTREL_ROBOTS_POLICY', '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    presetModuleConfig(playground)
    presetModuleConfig(playground)
    expect(collectedHostWarnings().map((warning) => [warning.check, warning.hint !== undefined])).toEqual([
      ['preset/site-url-unset', true],
      ['preset/robots-policy-unset', true],
    ])
    expect(warn).not.toHaveBeenCalled()
  })

  it('is collected by the config helpers, without the development password', () => {
    vi.stubEnv('NODE_ENV', 'test')
    for (const name of ['KESTREL_ADMIN_PASSWORD_HASH', 'KESTREL_MFA_KEY', 'KESTREL_DEVICE_KEY']) vi.stubEnv(name, '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    adminPasswordHash()
    mfaKey()
    vi.stubEnv('NODE_ENV', 'production')
    deviceKeys()
    expect(collectedHostWarnings().map((warning) => [warning.check, warning.hint])).toEqual([
      ['config/admin-password-hash-unset', 'set KESTREL_ADMIN_PASSWORD_HASH'],
      ['config/mfa-key-unset', 'set KESTREL_MFA_KEY'],
      ['config/device-key-unset', 'set KESTREL_DEVICE_KEY'],
    ])
    expect(
      collectedHostWarnings()
        .map((warning) => warning.message)
        .join(' '),
    ).not.toContain('change-me')
    expect(warn).not.toHaveBeenCalled()
  })
})
