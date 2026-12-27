import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { consoleLogger, type Logger } from '@michaelthielemann/kestrel'
import type { PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'

const project = vi.hoisted(() => ({
  modules: [] as { use: string; config?: unknown }[],
  pipelines: [] as PipelineDefinition[],
  logger: undefined as Logger | undefined,
}))

vi.mock('~~/kestrel.config', () => ({ default: { modules: project.modules } }))
vi.mock('#kestrel/consumer-logger', () => ({
  get default() {
    return project.logger ?? consoleLogger
  },
}))
vi.mock('#kestrel/consumer-pipelines', () => ({ pipelines: project.pipelines }))

type Plugin = () => void

function isPlugin(value: unknown): value is Plugin {
  return typeof value === 'function'
}

const ACCESS = {
  admin: '',
  site: '',
  trustProxy: false,
  proxyHops: 1,
  trustedHeader: '',
  trustedProxies: '',
  probes: 'listed',
  probeDetails: '',
}

async function loadWith(access: Record<string, unknown>): Promise<typeof import('./access')> {
  vi.stubGlobal('useRuntimeConfig', () => ({ kestrel: { access: { ...ACCESS, ...access } } }))
  const module = await import('./access')
  if (!isPlugin(module.default)) throw new Error('the plugin does not export a function')
  module.default()
  return module
}

describe('access plugin probe settings', () => {
  beforeEach(() => {
    project.modules.length = 0
    project.pipelines.length = 0
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('defaults to listed probes and details for operators only', async () => {
    const access = await loadWith({})
    expect(access.accessLists()).toMatchObject({ probes: 'listed', probeDetails: 'admin' })
    expect(access.probeDetailsSetting()).toBe('admin')
  })

  it("keeps the layer's runtime config default at details for operators only", async () => {
    const source = await readFile(new URL('../../nuxt.config.ts', import.meta.url), 'utf8')
    expect(source).toMatch(/access: \{[^}]*probeDetails: 'admin'/)
  })

  it('reads probeDetails all', async () => {
    const access = await loadWith({ probeDetails: 'all' })
    expect(access.accessLists()).toMatchObject({ probeDetails: 'all' })
    expect(access.probeDetailsSetting()).toBe('all')
  })

  it('reads probes minimal and probeDetails admin', async () => {
    const access = await loadWith({ probes: 'minimal', probeDetails: 'admin' })
    expect(access.accessLists()).toMatchObject({ probes: 'minimal', probeDetails: 'admin' })
    expect(access.probeDetailsSetting()).toBe('admin')
  })

  it('takes an empty value as the default', async () => {
    const access = await loadWith({ probes: '', probeDetails: '  ' })
    expect(access.accessLists()).toMatchObject({ probes: 'listed', probeDetails: 'admin' })
    vi.resetModules()
    const unset = await loadWith({ probes: undefined, probeDetails: undefined })
    expect(unset.accessLists()).toMatchObject({ probes: 'listed', probeDetails: 'admin' })
  })

  it('stops the start on a value it does not know', async () => {
    await expect(loadWith({ probes: 'open' })).rejects.toThrow(
      'ip allowlist: probes must be one of "listed", "minimal", got "open"',
    )
    vi.resetModules()
    await expect(loadWith({ probeDetails: 'none' })).rejects.toThrow(
      'ip allowlist: probeDetails must be one of "all", "admin", got "none"',
    )
  })
})

describe('access plugin site credentials', () => {
  beforeEach(() => {
    project.modules.length = 0
    project.pipelines.length = 0
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('strips the Secure session cookie and Authorization from site requests outside the admin list by default', async () => {
    const access = await loadWith({})
    expect(access.accessLists()).toMatchObject({
      siteCredentials: 'admin',
      stripSiteCredentials: '__Host-kestrel_token',
    })
  })

  it('names the plain session cookie when the cookie is not marked Secure', async () => {
    project.modules.push({ use: '@michaelthielemann/kestrel-authn-multi', config: { secureCookie: false } })
    expect((await loadWith({ siteCredentials: ' ' })).accessLists().stripSiteCredentials).toBe('kestrel_token')
  })

  it('names the plain session cookie of authn-single when its cookie is not marked Secure', async () => {
    project.modules.push({ use: '@michaelthielemann/kestrel-authn-single', config: { secureCookie: false } })
    expect((await loadWith({})).accessLists().stripSiteCredentials).toBe('kestrel_token')
  })

  it('keeps the credentials with siteCredentials all', async () => {
    const lists = (await loadWith({ siteCredentials: 'all' })).accessLists()
    expect(lists.siteCredentials).toBe('all')
    expect(lists.stripSiteCredentials).toBeUndefined()
  })

  it("keeps the layer's runtime config default at stripping", async () => {
    const source = await readFile(new URL('../../nuxt.config.ts', import.meta.url), 'utf8')
    expect(source).toMatch(/access: \{[^}]*siteCredentials: 'admin'/)
  })

  it('stops the start on a value it does not know', async () => {
    await expect(loadWith({ siteCredentials: 'none' })).rejects.toThrow(
      'ip allowlist: siteCredentials must be one of "admin", "all", got "none"',
    )
  })
})

describe('access plugin media listing', () => {
  beforeEach(() => {
    project.modules.length = 0
    project.pipelines.length = 0
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the library list in the admin scope unless the media module lists anonymously', async () => {
    expect((await loadWith({})).accessLists().anonymousMediaList).toBe(false)
    vi.resetModules()
    project.modules.push({ use: '@michaelthielemann/kestrel-media-default', config: { anonymousList: 'all' } })
    expect((await loadWith({})).accessLists().anonymousMediaList).toBe(true)
  })
})

describe('access plugin open admin warning', () => {
  beforeEach(() => {
    project.modules.length = 0
    project.pipelines.length = 0
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    project.logger = undefined
  })

  function openAdminWarnings(warn: { mock: { calls: unknown[][] } }): unknown[] {
    return warn.mock.calls
      .map((call) => call[0])
      .filter((message) => typeof message === 'string' && message.includes('NUXT_KESTREL_ACCESS_ADMIN'))
  }

  it('writes the start warnings to the logger of the project', async () => {
    const warnings: string[] = []
    project.logger = {
      step: () => undefined,
      info: () => undefined,
      error: () => undefined,
      warn: (message: string) => {
        warnings.push(message)
      },
    }
    await loadWith({})
    expect(warnings.some((message) => message.includes('NUXT_KESTREL_ACCESS_ADMIN'))).toBe(true)
  })

  it('warns once at start when the admin list is empty and no second factor is active', async () => {
    const warn = vi.spyOn(consoleLogger, 'warn').mockImplementation(() => undefined)
    await loadWith({})
    const warnings = openAdminWarnings(warn)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('no second factor is active')
  })

  it('leaves the second factor out of the warning when mfa-totp enforces it', async () => {
    project.modules.push({ use: '@michaelthielemann/kestrel-mfa-totp', config: { secretKey: 'k' } })
    project.pipelines.push({ name: 'login', steps: ['authn.login', 'mfa.check'] })
    const warn = vi.spyOn(consoleLogger, 'warn').mockImplementation(() => undefined)
    await loadWith({})
    const warnings = openAdminWarnings(warn)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).not.toContain('second factor')
  })

  it('keeps the second factor in the warning when the login pipeline lacks mfa.check', async () => {
    project.modules.push({ use: '@michaelthielemann/kestrel-mfa-totp', config: { secretKey: 'k' } })
    project.pipelines.push({ name: 'login', steps: ['authn.login'] })
    const warn = vi.spyOn(consoleLogger, 'warn').mockImplementation(() => undefined)
    await loadWith({})
    expect(openAdminWarnings(warn)[0]).toContain('no second factor is active')
  })

  function useRealPreset(features: ('ratelimit' | 'mfa')[]): void {
    const modules = presetModuleConfig({
      dataDir: 'data',
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: 'data/blobs' } },
      model: {
        locales: ['en'],
        defaultLocale: 'en',
        types: { settings: { kind: 'single', fields: { title: { type: 'text' } } } },
      },
      features,
      ...(features.includes('mfa') ? { mfa: { secretKey: 'a'.repeat(64) } } : {}),
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    })
    const preset = definePreset({
      modules,
      features,
      collections: { settings: { kind: 'single', fields: { title: { type: 'text' } } } },
    })
    project.modules.push(...modules)
    project.pipelines.push(...preset.pipelines)
  }

  it('reads the second factor from the pipelines the mfa feature of the preset produces', async () => {
    useRealPreset(['ratelimit', 'mfa'])
    const warn = vi.spyOn(consoleLogger, 'warn').mockImplementation(() => undefined)
    await loadWith({})
    expect(openAdminWarnings(warn)[0]).not.toContain('second factor')
  })

  it('keeps the second factor in the warning for a preset without the mfa feature', async () => {
    useRealPreset(['ratelimit'])
    const warn = vi.spyOn(consoleLogger, 'warn').mockImplementation(() => undefined)
    await loadWith({})
    expect(openAdminWarnings(warn)[0]).toContain('no second factor is active')
  })

  it('does not warn when the admin list is set', async () => {
    const warn = vi.spyOn(consoleLogger, 'warn').mockImplementation(() => undefined)
    await loadWith({ admin: '203.0.113.0/24' })
    expect(openAdminWarnings(warn)).toHaveLength(0)
  })
})
