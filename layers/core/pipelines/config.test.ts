import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { normalizeSiteUrl, pageUrl } from '@michaelthielemann/kestrel-delivery-static/site-url'
import { DELIVERY_MAX_AGE_SECONDS, presetModuleConfig } from './config'
import type { ModuleEntry, PresetModuleConfigOptions } from './config'
import { DEFAULT_LIMIT_INPUT_PIXELS } from '@michaelthielemann/kestrel-images-default/impl'
import eventsQueueModule from '@michaelthielemann/kestrel-events-queue'
import { checkPreset, delaysFor, lanesFor, presetBulkConfig, presetSchemas, referenceSchemas } from './index'
import type { Feature } from './index'
import type { CollectionModel } from './collections'
import { deviceKeys, envReplication } from '../config'
import { canonicalUrl } from '../app/utils/canonical'
import { resolveStorageTypes } from '../field-types'
import { contentModel, contentTypes, features } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import playgroundCollectionsUi from '../../../playground/shared/collections-ui'
import { clearHostWarnings, collectedHostWarnings } from '../config/host-warnings'

const DATA_DIR = '/srv/kestrel/data'
const DATABASE_FILE = resolve(DATA_DIR, 'kestrel.db')
const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const blobstore = {
  use: '@michaelthielemann/kestrel-blobstore-filesystem',
  config: { root: resolve(DATA_DIR, 'blobs') },
}
const roles = {
  roles: { admin: ['*'], editor: ['pages.*', 'media.*', 'images.read', 'settings.read', 'redirects.*'] },
  anonymous: ['pages.read', 'settings.read', 'media.read'],
}

function playgroundOptions(): PresetModuleConfigOptions {
  return {
    dataDir: DATA_DIR,
    blobstore,
    model: contentModel,
    features,
    fieldTypes,
    roles,
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
  }
}

function said(part: string): string[] {
  return collectedHostWarnings()
    .map((warning) => warning.message)
    .filter((message) => message.includes(part))
}

function hints(check: string): (string | undefined)[] {
  return collectedHostWarnings()
    .filter((warning) => warning.check === check)
    .map((warning) => warning.hint)
}

function configFor(modules: readonly ModuleEntry[], use: string): unknown {
  const entry = modules.find((entry) => entry.use === `@michaelthielemann/kestrel-${use}`)
  return entry === undefined ? undefined : effectiveModuleConfig(entry)
}

function fieldOf(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined
  const field: unknown = Reflect.get(value, key)
  return field
}

function moduleNames(modules: readonly ModuleEntry[]): string[] {
  return modules.map((entry) => entry.use)
}

beforeEach(() => {
  vi.stubEnv('NUXT_PUBLIC_SITE_URL', undefined)
  vi.stubEnv('KESTREL_ROBOTS_POLICY', undefined)
  vi.stubEnv('NUXT_APP_BASE_URL', undefined)
  vi.stubEnv('NUXT_APP_BUILD_ASSETS_DIR', undefined)
  vi.stubEnv('KESTREL_STORAGE_MIGRATIONS', undefined)
  vi.stubEnv('KESTREL_MIGRATIONS', undefined)
  vi.stubEnv('KESTREL_LOCAL_START', undefined)
  vi.stubEnv('KESTREL_DATABASE_FILE', undefined)
  vi.stubEnv('KESTREL_RECOVERY_USERNAME', undefined)
  vi.stubEnv('KESTREL_RECOVERY_PASSWORD_HASH', undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('presetModuleConfig with the playground inputs', () => {
  it("produces the module list the playground spelled out by hand, plus delivery's media publicPath", () => {
    const resolved = resolveStorageTypes(contentTypes, fieldTypes, 'presetModuleConfig')
    const { mount: _mount, ...blog } = { ...contentTypes.blog, ...resolved.blog }
    const storedTypes = {
      ...resolved,
      blog,
      settings: {
        ...resolved.settings,
        fields: { ...resolved.settings?.fields, mounts: { type: 'json', required: true } },
      },
    }
    function preset(values: Record<string, unknown>): { defaults: { from: string; values: Record<string, unknown> } } {
      return { defaults: { from: 'preset', values } }
    }

    const validated = presetSchemas({ features, collections: contentTypes, fieldTypes })

    expect(presetModuleConfig(playgroundOptions())).toEqual([
      { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(DATA_DIR, 'blobs') } },
      { use: '@michaelthielemann/kestrel-replication-sqlite', ...preset({ file: DATABASE_FILE }) },
      { use: '@michaelthielemann/kestrel-persistence-sqlite', ...preset({ file: DATABASE_FILE }) },
      { use: '@michaelthielemann/kestrel-sanitize-svg', config: {} },
      {
        use: '@michaelthielemann/kestrel-media-default',
        ...preset({
          prefix: 'media/',
          publicPath: '/media',
          allowedTypes: ['image/*', 'application/pdf'],
          deniedTypes: ['text/html', 'application/xhtml+xml'],
          maxBytes: 5242880,
          maxPixels: 52000000,
          locales: ['de', 'en'],
          defaultLocale: 'de',
          publicCopy: { prefix: 'site/' },
          storageMigrations: 'check',
          trashRetentionDays: 30,
        }),
      },
      {
        use: '@michaelthielemann/kestrel-images-default',
        ...preset({ publicPath: '/media', publicCopy: { prefix: 'site/' }, storageMigrations: 'check' }),
      },
      {
        use: '@michaelthielemann/kestrel-authn-multi',
        ...preset({
          identifier: 'username',
          minPasswordLength: 12,
          sessionTtlSeconds: 86400,
          secureCookie: true,
          bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH, roles: ['admin'] },
          storageMigrations: 'check',
        }),
      },
      {
        use: '@michaelthielemann/kestrel-authz-roles',
        ...preset({
          roles: { admin: ['*'], editor: ['pages.*', 'media.*', 'images.read', 'settings.read', 'redirects.*'] },
          anonymous: ['pages.read', 'settings.read', 'media.read'],
          anonymousFields: {
            settings: [
              'id',
              'title',
              'titlePosition',
              'titleSeparator',
              'description',
              'navigation',
              '_locales',
              '_translations',
              '_links',
            ],
            pages: [
              'id',
              'slug',
              'title',
              'body',
              'seo',
              'status',
              'shareImage',
              'accent',
              'layout',
              '_locales',
              '_translations',
              '_locale',
              '_links',
              'redirect',
              '_paths',
              'route.type',
            ],
            media: [
              'id',
              'path',
              'filename',
              'contentType',
              'size',
              'width',
              'height',
              'alt',
              'title',
              'description',
              'provenance.origin',
              'textOrigin.alt.kind',
              'textOrigin.title.kind',
              'textOrigin.description.kind',
              'focus',
              'variants[].size',
              'variants[].width',
              'variants[].height',
              'variants[].format',
              'variants[].path',
              'variants[].crop',
              'framing.width',
              'framing.height',
            ],
            mediaFile: ['headers.cache-control', 'headers.x-content-provenance', 'headers.x-kestrel-variant'],
            redirectRules: ['from', 'pattern', 'target', 'status'],
            indexFile: ['headers.cache-control', 'headers.etag'],
          },
          publicWrites: ['login'],
          permissionlessPipelines: [
            'me',
            'logout',
            'changePassword',
            'confirmPassword',
            'listOwnSessions',
            'endOwnSession',
            'endOtherSessions',
            'inboxMessages',
            'inboxUnread',
            'markInboxRead',
            'removeInboxMessages',
            'listBulkJobs',
            'readBulkJob',
            'cancelBulkJob',
            'retryBulkJob',
            'removeBulkJob',
          ],
          unlimitedPublicWrites: [],
        }),
      },
      {
        use: '@michaelthielemann/kestrel-content-default',
        ...preset({
          ...contentModel,
          types: storedTypes,
          liveWhen: { pages: { status: 'published' }, blog: { status: 'published' } },
          trashRetentionDays: 30,
          rejectNullRequired: false,
        }),
      },
      {
        use: '@michaelthielemann/kestrel-site-default',
        ...preset({
          routes: {
            pages: { home: 'home', liveWhen: { status: 'published' }, parentField: 'parent' },
            blog: { mount: true, liveWhen: { status: 'published' } },
          },
          mounts: { type: 'settings', field: 'mounts' },
          prefixPrimary: false,
          reservedPaths: ['/api', '/admin', '/media'],
        }),
      },
      {
        use: '@michaelthielemann/kestrel-references-default',
        ...preset({
          targets: {
            pages: { content: 'pages' },
            blog: { content: 'blog' },
            team: { content: 'team' },
            departments: { content: 'departments' },
            media: { media: true },
          },
          reportVerb: 'manage',
          accept: { 'pages.shareImage': ['image/*'], 'team.photo': ['image/*'] },
          schemas: Object.fromEntries(
            Object.entries(validated).filter(([key]) =>
              [
                'blog.body',
                'blog.days',
                'blog.hours',
                'blog.period',
                'blog.seo',
                'pages.body',
                'pages.seo',
                'redirects.rules',
                'settings.mounts',
                'settings.navigation',
              ].includes(key),
            ),
          ),
          watch: process.env.NODE_ENV !== 'production',
        }),
      },
      {
        use: '@michaelthielemann/kestrel-links-default',
        ...preset({ timeoutMs: 10000, concurrency: 4, recheckAfterSeconds: 21600, reportVerb: 'manage' }),
      },
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        ...preset({ schemas: validated, watch: process.env.NODE_ENV !== 'production' }),
      },
      { use: '@michaelthielemann/kestrel-renderer-nuxt', config: {} },
      {
        use: '@michaelthielemann/kestrel-delivery-static',
        ...preset({
          types: { pages: { omitHiddenBlocks: ['body'] }, blog: { omitHiddenBlocks: ['body'] } },
          prefix: 'site/',
          prefixPrimary: false,
          reservedPaths: ['/api', '/admin', '/media'],
          robots: { policy: 'disallow' },
          llms: { full: true, headings: { pages: 'Pages', blog: 'Blog' } },
          dependencies: {
            render: 'background',
            rendererReadsDocument: true,
            maxAgeSeconds: 86400,
            indexesDelayMs: 1000,
          },
        }),
      },
      {
        use: '@michaelthielemann/kestrel-revisions-default',
        ...preset({ statusField: 'status', liveStatuses: ['published'] }),
      },
      {
        use: '@michaelthielemann/kestrel-redirects-default',
        ...preset({
          prefix: 'site/',
          reservedPaths: [
            '/api',
            '/admin',
            '/media',
            '/_nuxt',
            '/__nuxt_island',
            '/__nuxt_error',
            '/_ipx',
            '/_preview',
          ],
          waitForDelivery: true,
        }),
      },
      { use: '@michaelthielemann/kestrel-audit-persistence', ...preset({}) },
      { use: '@michaelthielemann/kestrel-events-inmemory', config: {} },
      { use: '@michaelthielemann/kestrel-events-direct', config: {} },
      {
        use: '@michaelthielemann/kestrel-ratelimit-memory',
        ...preset({
          buckets: {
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
          },
          deviceCookies: { secretKey: deviceKeys().secretKey, secure: true },
        }),
      },
      { use: '@michaelthielemann/kestrel-insights', config: {} },
      { use: '@michaelthielemann/kestrel-presence-memory', config: {} },
      {
        use: '@michaelthielemann/kestrel-inbox-default',
        ...preset({ types: ['account.passwordSet', 'account.updated', 'bulk.finished'] }),
      },
      {
        use: '@michaelthielemann/kestrel-bulk-default',
        ...preset(
          presetBulkConfig({
            features,
            collections: contentTypes,
            modules: [{ use: '@michaelthielemann/kestrel-media-default', config: { trashRetentionDays: 30 } }],
          }),
        ),
      },
    ])
  })
})

describe('presetModuleConfig attributes its own values to the preset, never to raw config', () => {
  it("gives every value it computes a defaults layer, and leaves the consumer's own blobstore entry as plain config", () => {
    const modules = presetModuleConfig(playgroundOptions())
    const blobstore = modules.find((entry) => entry.use === '@michaelthielemann/kestrel-blobstore-filesystem')
    expect(blobstore?.defaults).toBeUndefined()
    expect(blobstore?.config).toEqual({ root: resolve(DATA_DIR, 'blobs') })

    for (const use of [
      '@michaelthielemann/kestrel-persistence-sqlite',
      '@michaelthielemann/kestrel-media-default',
      '@michaelthielemann/kestrel-delivery-static',
      '@michaelthielemann/kestrel-ratelimit-memory',
    ]) {
      const entry = modules.find((candidate) => candidate.use === use)
      expect(entry?.config, `${use} carries raw config instead of defaults`).toBeUndefined()
      expect(entry?.defaults?.from).toBe('preset')
    }

    const persistence = modules.find((entry) => entry.use === '@michaelthielemann/kestrel-persistence-sqlite')
    expect(persistence?.defaults).toEqual({ from: 'preset', values: { file: DATABASE_FILE } })
  })
})

describe("presetModuleConfig keeps the values a consumer passes to its options as that module's own config", () => {
  function entryOf(modules: readonly ModuleEntry[], use: string): ModuleEntry | undefined {
    return modules.find((entry) => entry.use === `@michaelthielemann/kestrel-${use}`)
  }

  it("puts audit retentionDays into config and leaves it out of the preset's defaults", () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['audit'], audit: { retentionDays: 90 } })
    const audit = entryOf(modules, 'audit-persistence')

    expect(audit?.config).toEqual({ retentionDays: 90 })
    expect(audit?.defaults?.values).not.toHaveProperty('retentionDays')
  })

  it('puts audit recordAttemptedUsername into config next to retentionDays, and leaves it out without the option', () => {
    const named = entryOf(
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['audit'],
        audit: { retentionDays: 90, recordAttemptedUsername: false },
      }),
      'audit-persistence',
    )
    expect(named?.config).toEqual({ retentionDays: 90, recordAttemptedUsername: false })
    expect(named?.defaults?.values).toEqual({})

    const unnamed = entryOf(
      presetModuleConfig({ ...playgroundOptions(), features: ['audit'], audit: { retentionDays: 90 } }),
      'audit-persistence',
    )
    expect(unnamed?.config).toEqual({ retentionDays: 90 })
    expect(
      entryOf(presetModuleConfig({ ...playgroundOptions(), features: ['audit'] }), 'audit-persistence')?.defaults
        ?.values,
    ).toEqual({})
  })

  it('refuses audit recordTransferFailures, which only definePreset() takes', () => {
    const options = { ...playgroundOptions(), features: ['audit' as const] }
    // @ts-expect-error recordTransferFailures is not an option of presetModuleConfig()
    expect(() => presetModuleConfig({ ...options, audit: { recordTransferFailures: true } })).toThrow(
      'pass audit: { recordTransferFailures } to definePreset()',
    )
  })

  it('refuses audit recordChanges, which only definePreset() takes', () => {
    const options = { ...playgroundOptions(), features: ['audit' as const] }
    // @ts-expect-error recordChanges is not an option of presetModuleConfig()
    expect(() => presetModuleConfig({ ...options, audit: { recordChanges: true } })).toThrow(
      'pass audit: { recordChanges } to definePreset()',
    )
    // @ts-expect-error recordChanges is not an option of presetModuleConfig()
    expect(() => presetModuleConfig({ ...options, audit: { recordChanges: false } })).toThrow('definePreset()')
  })

  it('passes a replication siteId to replication-sqlite as config, next to the file in its defaults, and nothing without one', () => {
    const named = entryOf(
      presetModuleConfig({ ...playgroundOptions(), replication: { siteId: 'production' } }),
      'replication-sqlite',
    )
    expect(named?.config).toEqual({ siteId: 'production' })
    expect(named?.defaults?.values).toEqual({ file: DATABASE_FILE })

    const unnamed = entryOf(presetModuleConfig(playgroundOptions()), 'replication-sqlite')
    expect(unnamed?.config).toBeUndefined()
    expect(unnamed?.defaults?.values).toEqual({ file: DATABASE_FILE })
    expect(
      entryOf(presetModuleConfig({ ...playgroundOptions(), replication: {} }), 'replication-sqlite')?.config,
    ).toBeUndefined()
  })

  it('does not derive the replication siteId from the site URL', () => {
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.test')
    expect(entryOf(presetModuleConfig(playgroundOptions()), 'replication-sqlite')?.config).toBeUndefined()
  })

  describe('the replication siteId in a local start', () => {
    const siteIdOf = (options: Partial<PresetModuleConfigOptions> = {}): unknown =>
      fieldOf(
        configFor(
          presetModuleConfig({ ...playgroundOptions(), features: ['references', 'replication'], ...options }),
          'replication-sqlite',
        ),
        'siteId',
      )
    const computed = (): Feature[] => ['references', 'replication']
    const DECLARED: readonly Feature[] = ['references', 'replication']

    it.each([
      ['declared as a constant', DECLARED],
      ['written inline', ['references', 'replication'] as const],
      ['computed by a function', computed()],
    ])('is the stand-in for features %s that include replication', (_, enabled) => {
      vi.stubEnv('KESTREL_LOCAL_START', '1')

      expect(siteIdOf({ features: enabled })).toBe('local-start')
      expect(siteIdOf({ features: enabled, replication: {} })).toBe('local-start')
    })

    it('gives way to a siteId the project passes', () => {
      vi.stubEnv('KESTREL_LOCAL_START', '1')

      expect(siteIdOf({ replication: { siteId: 'production' } })).toBe('production')
    })

    it('gives way to a siteId given through overrides', () => {
      vi.stubEnv('KESTREL_LOCAL_START', '1')

      expect(
        siteIdOf({ overrides: { '@michaelthielemann/kestrel-replication-sqlite': { siteId: 'production' } } }),
      ).toBe('production')
    })

    it('is left out without the replication feature, with envReplication() passing nothing', () => {
      vi.stubEnv('KESTREL_LOCAL_START', '1')
      vi.stubEnv('KESTREL_REPLICA_SITE_ID', undefined)

      const modules = presetModuleConfig({
        ...playgroundOptions(),
        features: ['references'],
        replication: envReplication(),
      })

      expect(moduleNames(modules)).not.toContain('@michaelthielemann/kestrel-replication-sqlite')
    })

    it.each([undefined, '', '0'])(
      'is not there outside a local start, where the preset still refuses the missing value (KESTREL_LOCAL_START %j)',
      (value) => {
        vi.stubEnv('KESTREL_LOCAL_START', value)
        const modules = presetModuleConfig({ ...playgroundOptions(), features: ['references', 'replication'] })

        expect(fieldOf(configFor(modules, 'replication-sqlite'), 'siteId')).toBeUndefined()
        expect(
          checkPreset({
            modules,
            features: ['references', 'replication'],
            collections: contentTypes,
            fieldTypes,
          }).problems.map((problem) => problem.code),
        ).toContain('preset/replica-site-id-unset')
      },
    )
  })

  it('refuses an empty replication siteId, and one without the replication feature', () => {
    expect(() => presetModuleConfig({ ...playgroundOptions(), replication: { siteId: '' } })).toThrow(
      'presetModuleConfig: replication.siteId must be a non-empty string',
    )
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: features.filter((feature) => feature !== 'replication'),
        replication: { siteId: 'production' },
      }),
    ).toThrow('presetModuleConfig: replication.siteId needs the "replication" feature')
  })

  it('lets an override replace the report verb of the links and references reports', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['references', 'links'],
      overrides: {
        '@michaelthielemann/kestrel-links-default': { reportVerb: 'read' },
        '@michaelthielemann/kestrel-references-default': { reportVerb: 'write' },
      },
    })

    expect(fieldOf(configFor(modules, 'links-default'), 'reportVerb')).toBe('read')
    expect(fieldOf(configFor(modules, 'references-default'), 'reportVerb')).toBe('write')
  })

  it("puts the second factor's enforce, issuer and keys into config when the options give them", () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: [...features, 'mfa'],
      mfa: { enforce: 'none', issuer: 'Example Site', secretKey: 'cd'.repeat(32) },
    })
    const mfa = entryOf(modules, 'mfa-totp')

    expect(mfa?.config).toEqual({ enforce: 'none', issuer: 'Example Site', secretKey: 'cd'.repeat(32) })
    expect(mfa?.defaults?.values).toEqual({})
  })

  it('splits a nested option into config and leaves the derived siblings in defaults', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      ratelimit: { login: { limit: 9, windowSeconds: 30 }, deviceCookies: { maxAgeSeconds: 3600 } },
      session: { minPasswordLength: 16 },
      homeSlug: 'start',
      llms: { full: false },
      sitemap: false,
    })

    const ratelimit = entryOf(modules, 'ratelimit-memory')
    expect(ratelimit?.config).toEqual({
      buckets: { login: { limit: 9, windowSeconds: 30 } },
      deviceCookies: { maxAgeSeconds: 3600 },
    })
    expect(fieldOf(fieldOf(ratelimit?.defaults?.values, 'buckets'), 'login')).toBeUndefined()
    expect(fieldOf(fieldOf(ratelimit?.defaults?.values, 'deviceCookies'), 'secretKey')).toBe(deviceKeys().secretKey)
    expect(entryOf(modules, 'authn-multi')?.config).toEqual({ minPasswordLength: 16 })
    expect(entryOf(modules, 'site-default')?.config).toEqual({ routes: { pages: { home: 'start' } } })
    expect(entryOf(modules, 'delivery-static')?.config).toEqual({ sitemap: false, llms: { full: false } })
  })

  it('keeps the effective config of every module the same as one layer of values', () => {
    const options: PresetModuleConfigOptions = {
      ...playgroundOptions(),
      features: [...features, 'audit', 'mfa', 'eventsQueue'],
      audit: { retentionDays: 90 },
      mfa: { enforce: 'none', secretKey: 'cd'.repeat(32) },
      revisions: { keep: 7 },
      eventsQueue: { pollMs: 250 },
      media: { maxBytes: 1024 },
      ratelimit: { loginAccount: { limit: 3, windowSeconds: 60 }, knownDevice: { limit: 4, windowSeconds: 60 } },
      robots: { policy: 'allow' },
    }
    const modules = presetModuleConfig(options)

    expect(configFor(modules, 'audit-persistence')).toEqual({ retentionDays: 90 })
    expect(configFor(modules, 'revisions-default')).toMatchObject({ keep: 7, statusField: 'status' })
    expect(configFor(modules, 'events-queue')).toMatchObject({ pollMs: 250 })
    expect(entryOf(modules, 'events-queue')?.config).toEqual({ pollMs: 250 })
    expect(configFor(modules, 'media-default')).toMatchObject({ maxBytes: 1024, prefix: 'media/' })
    expect(fieldOf(fieldOf(configFor(modules, 'ratelimit-memory'), 'buckets'), 'loginAccount')).toEqual({
      limit: 3,
      windowSeconds: 60,
      key: 'username',
      field: 'username',
      counts: 'failures',
      knownDevices: { limit: 4, windowSeconds: 60 },
    })
    expect(fieldOf(configFor(modules, 'delivery-static'), 'robots')).toEqual({ policy: 'allow' })
    expect(fieldOf(entryOf(modules, 'delivery-static')?.config, 'robots')).toEqual({ policy: 'allow' })
  })

  it("merges an override with the consumer's own values of the same module", () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['audit'],
      audit: { retentionDays: 90 },
      overrides: { '@michaelthielemann/kestrel-audit-persistence': { securityEvents: false } },
    })

    expect(entryOf(modules, 'audit-persistence')?.config).toEqual({ retentionDays: 90, securityEvents: false })
  })
})

describe('derived references targets', () => {
  it('maps pages to its content type, a media ref to the media@1 files and a ref to another collection to that content type', () => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: {}, shareImage: { type: 'ref', to: 'media' } } },
      news: {
        kind: 'multi',
        fields: {
          slug: {},
          status: {},
          body: {},
          author: { type: 'ref', to: 'people' },
          cover: { type: 'ref', to: 'media' },
        },
      },
      people: { kind: 'multi', fields: { name: {} } },
    }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, features: ['references'] })

    expect(configFor(modules, 'references-default')).toEqual({
      targets: {
        pages: { content: 'pages' },
        media: { media: true },
        news: { content: 'news' },
        people: { content: 'people' },
      },
      reportVerb: 'manage',
      accept: { 'pages.shareImage': ['image/*'], 'news.cover': ['image/*'] },
    })
  })

  it('ignores a ref whose target is neither media nor a collection in the model', () => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: {}, owner: { type: 'ref', to: 'nowhere' } } },
    }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, features: ['references'] })

    expect(configFor(modules, 'references-default')).toEqual({
      targets: { pages: { content: 'pages' }, media: { media: true } },
      reportVerb: 'manage',
    })
  })

  it('targets the media files and every multi collection, so ids inside blocks can point at them', () => {
    const types: Record<string, CollectionModel> = {
      settings: { kind: 'single', fields: { title: { type: 'text' } } },
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: { type: 'json' } } },
      authors: { kind: 'multi', fields: { name: { type: 'text' } } },
    }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, features: ['references'] })

    expect(fieldOf(configFor(modules, 'references-default'), 'targets')).toEqual({
      pages: { content: 'pages' },
      media: { media: true },
      authors: { content: 'authors' },
    })
  })

  it('hands references-default the schema of every json field the validator checks, so ids inside blocks are indexed', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/srv/app/.nuxt/kestrel/pages.body.json')
    const types: Record<string, CollectionModel> = {
      settings: { kind: 'single', fields: { title: { type: 'text' }, navigation: { type: 'json' } } },
      pages: { kind: 'multi', fields: { slug: { type: 'slug' }, status: {}, body: { type: 'json' } } },
      news: { kind: 'multi', fields: { slug: { type: 'slug' }, status: {}, body: { type: 'json' } }, mount: true },
    }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, features: ['references'] })
    const schemas = fieldOf(configFor(modules, 'references-default'), 'schemas')
    const validated = fieldOf(configFor(modules, 'validate-jsonschema'), 'schemas')

    expect(Object.keys(schemas ?? {}).sort()).toEqual([
      'news.body',
      'pages.body',
      'settings.mounts',
      'settings.navigation',
    ])
    expect(fieldOf(schemas, 'pages.body')).toBe('/srv/app/.nuxt/kestrel/pages.body.json')
    expect(fieldOf(schemas, 'news.body')).toBe('/srv/app/.nuxt/kestrel/pages.body.json')
    expect(fieldOf(schemas, 'settings.navigation')).toEqual(fieldOf(validated, 'settings.navigation'))
    expect(fieldOf(configFor(modules, 'references-default'), 'watch')).toBe(
      fieldOf(configFor(modules, 'validate-jsonschema'), 'watch'),
    )
  })

  it('gives a hand-written list, through referenceSchemas(), the schemas it hands references-default', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/srv/app/.nuxt/kestrel/pages.body.json')
    const modules = presetModuleConfig({ ...playgroundOptions(), collectionsUi: playgroundCollectionsUi })
    const handWritten = referenceSchemas({
      features,
      collections: contentTypes,
      fieldTypes,
      collectionsUi: playgroundCollectionsUi,
    })

    expect(handWritten).toEqual(fieldOf(configFor(modules, 'references-default'), 'schemas'))
    expect(fieldOf(handWritten, 'pages.body')).toBe('/srv/app/.nuxt/kestrel/pages.body.json')
  })

  it('hands references-default the json field schemas of an override on the validator, which definePreset() accepts', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/srv/app/.nuxt/kestrel/pages.body.json')
    const seo = { type: 'object', properties: { cover: { type: 'string', 'x-kestrel-ref': 'media' } } }
    const validated = {
      ...presetSchemas({ features, collections: contentTypes, fieldTypes, collectionsUi: playgroundCollectionsUi }),
      'pages.seo': seo,
    }
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      collectionsUi: playgroundCollectionsUi,
      overrides: { '@michaelthielemann/kestrel-validate-jsonschema': { schemas: validated } },
    })

    expect(fieldOf(fieldOf(configFor(modules, 'references-default'), 'schemas'), 'pages.seo')).toEqual(seo)
    const { warnings } = checkPreset({
      modules,
      features,
      collections: contentTypes,
      collectionsUi: playgroundCollectionsUi,
      fieldTypes,
    })
    expect(warnings.map((warning) => warning.code)).not.toContain('preset/references-needs-schemas')
  })
})

describe('field schemas the preset checks on write', () => {
  it('leaves no schema of the playground unchecked when both calls get the same options, and names the field type definePreset() is not given', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/srv/app/.nuxt/kestrel/pages.body.json')
    const allFeatures: Feature[] = [...features, 'redirects']
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: allFeatures,
      collectionsUi: playgroundCollectionsUi,
    })
    const uncheckedOf = (fieldTypesGiven: boolean): string[] =>
      checkPreset({
        modules,
        features: allFeatures,
        collections: contentTypes,
        collectionsUi: playgroundCollectionsUi,
        ...(fieldTypesGiven ? { fieldTypes } : {}),
      })
        .problems.filter((problem) => problem.code === 'preset/unchecked-field-schema')
        .map((problem) => problem.pipeline ?? '')
    expect(uncheckedOf(true)).toEqual([])
    expect(uncheckedOf(false)).toEqual(['createPage', 'updatePage'])
  })
})

describe('derived delivery types', () => {
  it('delivers pages and every mounted collection and leaves the others out, with a heading per mounted collection', () => {
    const types: Record<string, CollectionModel> = {
      settings: { kind: 'single', fields: { title: {} } },
      redirects: { kind: 'single', fields: { rules: {} } },
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: {} } },
      news: { kind: 'multi', fields: { slug: {}, status: {}, body: {} }, mount: true },
      archive: { kind: 'multi', fields: { slug: {}, status: {}, body: {} } },
      people: { kind: 'multi', fields: { slug: {}, name: {} } },
      profile: { kind: 'single', fields: { slug: {}, status: {}, body: {} } },
    }
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      model: { types },
      features: ['delivery', 'sanitizeSvg'],
    })
    const delivery = configFor(modules, 'delivery-static')

    expect(delivery).toEqual({
      types: { pages: { omitHiddenBlocks: ['body'] }, news: { omitHiddenBlocks: ['body'] } },
      prefix: 'site/',
      prefixPrimary: false,
      reservedPaths: ['/api', '/admin', '/media'],
      robots: { policy: 'disallow' },
      llms: { full: true, headings: { pages: 'Pages', news: 'News' } },
      dependencies: { render: 'background', rendererReadsDocument: true, maxAgeSeconds: 86400, indexesDelayMs: 1000 },
    })
  })
})

describe('derived media locales', () => {
  it('takes locales and defaultLocale from the content model', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      model: { locales: ['fr', 'it'], defaultLocale: 'it', types: contentTypes },
    })

    expect(configFor(modules, 'media-default')).toEqual({
      prefix: 'media/',
      publicPath: '/media',
      allowedTypes: ['image/*', 'application/pdf'],
      deniedTypes: ['text/html', 'application/xhtml+xml'],
      maxBytes: 5242880,
      maxPixels: 52000000,
      locales: ['fr', 'it'],
      defaultLocale: 'it',
      publicCopy: { prefix: 'site/' },
      storageMigrations: 'check',
      trashRetentionDays: 30,
    })
  })

  it('omits both keys for a model without locales', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types: contentTypes } })

    expect(configFor(modules, 'media-default')).toEqual({
      prefix: 'media/',
      publicPath: '/media',
      allowedTypes: ['image/*', 'application/pdf'],
      deniedTypes: ['text/html', 'application/xhtml+xml'],
      maxBytes: 5242880,
      maxPixels: 52000000,
      publicCopy: { prefix: 'site/' },
      storageMigrations: 'check',
      trashRetentionDays: 30,
    })
  })

  it('throws naming a reserved locale', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        model: { locales: ['de', 'media'], defaultLocale: 'de', types: contentTypes },
      }),
    ).toThrow(
      'presetModuleConfig: locale "media" is reserved (it would put pages under /media/, which the server uses for media)',
    )
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        model: { locales: ['de'], defaultLocale: 'api', types: contentTypes },
      }),
    ).toThrow(
      'presetModuleConfig: locale "api" is reserved (it would put pages under /api/, which the server uses for api)',
    )
  })
})

describe('public media copies', () => {
  it('omits publicCopy from media-default and images-default without the delivery feature', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['images'] })
    expect(configFor(modules, 'media-default')).not.toHaveProperty('publicCopy')
    expect(configFor(modules, 'images-default')).toEqual({ publicPath: '/media', storageMigrations: 'check' })
  })

  it('sets publicCopy on media-default alone when images is not enabled', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['delivery', 'sanitizeSvg'] })
    expect(configFor(modules, 'media-default')).toMatchObject({ publicCopy: { prefix: 'site/' } })
    expect(configFor(modules, 'images-default')).toBeUndefined()
  })
})

describe('storage migrations switch', () => {
  it('sets storageMigrations check on media-default, images-default and authn-multi when KESTREL_STORAGE_MIGRATIONS is unset, also in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const modules = presetModuleConfig(playgroundOptions())
    expect(fieldOf(configFor(modules, 'media-default'), 'storageMigrations')).toBe('check')
    expect(fieldOf(configFor(modules, 'images-default'), 'storageMigrations')).toBe('check')
    expect(fieldOf(configFor(modules, 'authn-multi'), 'storageMigrations')).toBe('check')
  })

  it('takes apply from KESTREL_STORAGE_MIGRATIONS for all three modules', () => {
    vi.stubEnv('KESTREL_STORAGE_MIGRATIONS', 'apply')
    const modules = presetModuleConfig(playgroundOptions())
    expect(fieldOf(configFor(modules, 'media-default'), 'storageMigrations')).toBe('apply')
    expect(fieldOf(configFor(modules, 'images-default'), 'storageMigrations')).toBe('apply')
    expect(fieldOf(configFor(modules, 'authn-multi'), 'storageMigrations')).toBe('apply')
  })

  it('is not switched by KESTREL_MIGRATIONS, which belongs to the content migrations', () => {
    vi.stubEnv('KESTREL_MIGRATIONS', 'apply')
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: [...features, 'migrations'],
      migrations: { migrations: [], mode: 'apply' },
    })
    expect(fieldOf(configFor(modules, 'media-default'), 'storageMigrations')).toBe('check')
    expect(fieldOf(configFor(modules, 'images-default'), 'storageMigrations')).toBe('check')
    expect(fieldOf(configFor(modules, 'authn-multi'), 'storageMigrations')).toBe('check')
    expect(fieldOf(configFor(modules, 'migrations-default'), 'mode')).toBe('apply')
  })

  it('refuses another value of KESTREL_STORAGE_MIGRATIONS while the config loads', () => {
    vi.stubEnv('KESTREL_STORAGE_MIGRATIONS', 'yes')
    expect(() => presetModuleConfig(playgroundOptions())).toThrow(
      'kestrel.config: KESTREL_STORAGE_MIGRATIONS must be "check" or "apply", not "yes"',
    )
  })

  it('lets an override of the module win over the variable', () => {
    vi.stubEnv('KESTREL_STORAGE_MIGRATIONS', 'apply')
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-images-default': { storageMigrations: 'check' } },
    })
    expect(fieldOf(configFor(modules, 'images-default'), 'storageMigrations')).toBe('check')
    expect(fieldOf(configFor(modules, 'media-default'), 'storageMigrations')).toBe('apply')
  })
})

describe('database file', () => {
  it('opens KESTREL_DATABASE_FILE instead of kestrel.db in the data directory when it is set, for persistence and replication', () => {
    vi.stubEnv('KESTREL_DATABASE_FILE', '/srv/work/migrated.db')
    const modules = presetModuleConfig({ ...playgroundOptions(), features: [...features, 'replication'] })
    expect(fieldOf(configFor(modules, 'persistence-sqlite'), 'file')).toBe('/srv/work/migrated.db')
    expect(fieldOf(configFor(modules, 'replication-sqlite'), 'file')).toBe('/srv/work/migrated.db')
  })

  it('resolves a relative KESTREL_DATABASE_FILE against the process cwd and ignores an empty one', () => {
    vi.stubEnv('KESTREL_DATABASE_FILE', 'state/site.db')
    expect(fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'persistence-sqlite'), 'file')).toBe(
      resolve('state/site.db'),
    )
    vi.stubEnv('KESTREL_DATABASE_FILE', '')
    expect(fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'persistence-sqlite'), 'file')).toBe(
      DATABASE_FILE,
    )
  })
})

describe('emergency access after a lockout', () => {
  const withMfa = (): PresetModuleConfigOptions => ({
    ...playgroundOptions(),
    features: [...features, 'mfa'],
    mfa: { secretKey: 'cd'.repeat(32) },
  })

  it('gives neither module a recovery while the variables are unset', () => {
    const modules = presetModuleConfig(withMfa())
    expect(fieldOf(configFor(modules, 'authn-multi'), 'recovery')).toBeUndefined()
    expect(fieldOf(configFor(modules, 'mfa-totp'), 'recovery')).toBeUndefined()
  })

  it('feeds both modules from KESTREL_RECOVERY_USERNAME and KESTREL_RECOVERY_PASSWORD_HASH', () => {
    vi.stubEnv('KESTREL_RECOVERY_USERNAME', 'owner')
    vi.stubEnv('KESTREL_RECOVERY_PASSWORD_HASH', PASSWORD_HASH)
    const modules = presetModuleConfig(withMfa())
    expect(fieldOf(configFor(modules, 'authn-multi'), 'recovery')).toEqual({
      username: 'owner',
      passwordHash: PASSWORD_HASH,
    })
    expect(fieldOf(configFor(modules, 'mfa-totp'), 'recovery')).toEqual({
      username: 'owner',
      passwordHash: PASSWORD_HASH,
    })
    expect(fieldOf(configFor(modules, 'authn-multi'), 'bootstrap')).toEqual({
      username: 'admin',
      passwordHash: PASSWORD_HASH,
      roles: ['admin'],
    })
  })

  it('gives authn-multi alone the recovery without the mfa feature', () => {
    vi.stubEnv('KESTREL_RECOVERY_USERNAME', 'owner')
    vi.stubEnv('KESTREL_RECOVERY_PASSWORD_HASH', PASSWORD_HASH)
    const modules = presetModuleConfig(playgroundOptions())
    expect(fieldOf(configFor(modules, 'authn-multi'), 'recovery')).toEqual({
      username: 'owner',
      passwordHash: PASSWORD_HASH,
    })
    expect(configFor(modules, 'mfa-totp')).toBeUndefined()
  })

  it('takes the recovery option over the variables, and null turns it off', () => {
    vi.stubEnv('KESTREL_RECOVERY_USERNAME', 'owner')
    vi.stubEnv('KESTREL_RECOVERY_PASSWORD_HASH', PASSWORD_HASH)
    const given = presetModuleConfig({ ...withMfa(), recovery: { username: 'editor', passwordHash: PASSWORD_HASH } })
    expect(fieldOf(configFor(given, 'mfa-totp'), 'recovery')).toEqual({
      username: 'editor',
      passwordHash: PASSWORD_HASH,
    })
    const off = presetModuleConfig({ ...withMfa(), recovery: null })
    expect(fieldOf(configFor(off, 'authn-multi'), 'recovery')).toBeUndefined()
    expect(fieldOf(configFor(off, 'mfa-totp'), 'recovery')).toBeUndefined()
  })

  it('passes the roles of the recovery option to authn-multi alone', () => {
    const given = presetModuleConfig({
      ...withMfa(),
      recovery: { username: 'editor', passwordHash: PASSWORD_HASH, roles: ['admin'] },
    })
    expect(fieldOf(configFor(given, 'authn-multi'), 'recovery')).toEqual({
      username: 'editor',
      passwordHash: PASSWORD_HASH,
      roles: ['admin'],
    })
    expect(fieldOf(configFor(given, 'mfa-totp'), 'recovery')).toEqual({
      username: 'editor',
      passwordHash: PASSWORD_HASH,
    })
  })

  it('refuses one variable without the other while the config loads', () => {
    vi.stubEnv('KESTREL_RECOVERY_USERNAME', 'owner')
    expect(() => presetModuleConfig(withMfa())).toThrow(
      'kestrel.config: KESTREL_RECOVERY_PASSWORD_HASH must be set together with KESTREL_RECOVERY_USERNAME',
    )
  })
})

describe('svg sanitize guard', () => {
  it('throws when publicCopy is on, svg is allowed by default, and sanitizeSvg is not enabled', () => {
    expect(() => presetModuleConfig({ ...playgroundOptions(), features: ['delivery'] })).toThrow(
      'presetModuleConfig: media-default has publicCopy set (the "delivery" feature sets it) and its allowedTypes allow "image/svg+xml", but the "sanitizeSvg" feature is not enabled' +
        ' – either add "sanitizeSvg" to features (it inserts sanitize.svg before media.upload) or deny "image/svg+xml" in media.deniedTypes',
    )
  })

  it('passes when sanitizeSvg is enabled alongside publicCopy', () => {
    expect(() => presetModuleConfig({ ...playgroundOptions(), features: ['delivery', 'sanitizeSvg'] })).not.toThrow()
  })

  it('passes when publicCopy is on but media.deniedTypes explicitly excludes svg', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { deniedTypes: ['text/html', 'application/xhtml+xml', 'image/svg+xml'] },
      }),
    ).not.toThrow()
  })

  it('passes when publicCopy is on but media.allowedTypes never matches svg', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { allowedTypes: ['application/pdf'] },
      }),
    ).not.toThrow()
  })

  it('passes without the delivery feature, even with svg allowed and sanitizeSvg off', () => {
    expect(() => presetModuleConfig({ ...playgroundOptions(), features: ['images'] })).not.toThrow()
  })

  it('passes when overrides deny svg on media-default', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        overrides: { '@michaelthielemann/kestrel-media-default': { deniedTypes: ['text/html', 'image/svg+xml'] } },
      }),
    ).not.toThrow()
  })

  it('throws when overrides allow svg again after media.deniedTypes denied it', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { deniedTypes: ['image/svg+xml'] },
        overrides: { '@michaelthielemann/kestrel-media-default': { deniedTypes: ['text/html'] } },
      }),
    ).toThrow(/sanitizeSvg/)
  })

  it('throws when overrides set publicCopy without the delivery feature', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['images'],
        overrides: { '@michaelthielemann/kestrel-media-default': { publicCopy: { prefix: 'site/' } } },
      }),
    ).toThrow(/sanitizeSvg/)
  })

  it('compares types case-insensitively and ignores parameters', () => {
    expect(() =>
      presetModuleConfig({ ...playgroundOptions(), features: ['delivery'], media: { deniedTypes: ['Image/SVG+XML'] } }),
    ).not.toThrow()
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { deniedTypes: [' image/svg+xml; charset=utf-8'] },
      }),
    ).not.toThrow()
    expect(() =>
      presetModuleConfig({ ...playgroundOptions(), features: ['delivery'], media: { allowedTypes: ['IMAGE/*'] } }),
    ).toThrow(/sanitizeSvg/)
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { allowedTypes: ['Image/Svg+Xml'] },
      }),
    ).toThrow(/sanitizeSvg/)
  })

  it('treats image/*, */* and * as allowing svg, and as denying it', () => {
    for (const pattern of ['image/*', '*/*', '*']) {
      expect(
        () =>
          presetModuleConfig({ ...playgroundOptions(), features: ['delivery'], media: { allowedTypes: [pattern] } }),
        pattern,
      ).toThrow(/sanitizeSvg/)
      expect(
        () => presetModuleConfig({ ...playgroundOptions(), features: ['delivery'], media: { deniedTypes: [pattern] } }),
        pattern,
      ).not.toThrow()
    }
  })

  it('lets a malformed pattern match nothing, allowed or denied', () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { allowedTypes: ['image/svg+xml, text/html'] },
      }),
    ).not.toThrow()
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { deniedTypes: ['image/svg+xml,'] },
      }),
    ).toThrow(/sanitizeSvg/)
  })

  it("does not treat another type family's wildcard as svg", () => {
    expect(() =>
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['delivery'],
        media: { allowedTypes: ['application/*', 'video/*'] },
      }),
    ).not.toThrow()
  })
})

describe('events-queue lanes', () => {
  it('puts generateImageVariants in its own lane when eventsQueue and images are both on', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['eventsQueue', 'images'] })
    expect(configFor(modules, 'events-queue')).toEqual({
      relayPipelines: [],
      lanes: { variants: ['generateImageVariants'] },
      delayMs: {},
    })
  })

  it('has no lanes without images and delivery', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['eventsQueue'] })
    expect(configFor(modules, 'events-queue')).toEqual({ relayPipelines: [], lanes: {}, delayMs: {} })
  })

  it("sets the queue's lanes to lanesFor(features) for every feature subset", () => {
    const optional: Feature[] = ['delivery', 'images', 'audit', 'sanitizeSvg']
    for (let mask = 0; mask < 1 << optional.length; mask++) {
      const chosen: Feature[] = ['eventsQueue', ...optional.filter((_, index) => (mask & (1 << index)) !== 0)]
      if (chosen.includes('delivery') && !chosen.includes('sanitizeSvg')) continue
      const lanes = fieldOf(
        configFor(presetModuleConfig({ ...playgroundOptions(), features: chosen }), 'events-queue'),
        'lanes',
      )
      expect(lanes, chosen.join(', ')).toEqual(lanesFor(chosen))
    }
  })

  it('runs page re-renders and the llms-full.txt export in the pages lane, the index export in the indexes lane and image variants in the variants lane', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['eventsQueue', 'delivery', 'images', 'sanitizeSvg', 'audit'],
    })
    expect(fieldOf(configFor(modules, 'events-queue'), 'lanes')).toEqual({
      pages: ['republishOutput', 'refreshLlms'],
      indexes: ['refreshIndexes'],
      variants: ['generateImageVariants'],
    })
  })

  it('holds the index exports back by delaysFor(features), which a queue option cannot replace', () => {
    const features: Feature[] = ['eventsQueue', 'delivery', 'sanitizeSvg']
    const modules = presetModuleConfig({ ...playgroundOptions(), features, eventsQueue: { pollMs: 200 } })
    expect(fieldOf(configFor(modules, 'events-queue'), 'delayMs')).toEqual({ refreshIndexes: 1000, refreshLlms: 3000 })
    expect(fieldOf(configFor(modules, 'events-queue'), 'delayMs')).toEqual(delaysFor(features))
  })

  it('holds the export of redirects.json back only for a model with pages, so the preset accepts its own config', () => {
    const features: Feature[] = ['eventsQueue', 'redirects']
    const options = playgroundOptions()
    const { pages: _pages, blog: _blog, ...rest } = options.model.types
    expect(fieldOf(configFor(presetModuleConfig({ ...options, features }), 'events-queue'), 'delayMs')).toEqual({
      refreshRedirects: 1000,
    })
    expect(
      fieldOf(
        configFor(presetModuleConfig({ ...options, features, model: { types: rest } }), 'events-queue'),
        'delayMs',
      ),
    ).toEqual({})
  })
})

describe('dependent re-rendering', () => {
  function dependenciesOf(modules: readonly ModuleEntry[]): unknown {
    return fieldOf(configFor(modules, 'delivery-static'), 'dependencies')
  }

  it('renders marked pages in the background, records what the renderer reads and holds the index exports back a second without the queue', () => {
    expect(dependenciesOf(presetModuleConfig(playgroundOptions()))).toEqual({
      render: 'background',
      rendererReadsDocument: true,
      maxAgeSeconds: 86400,
      indexesDelayMs: 1000,
    })
  })

  it('re-renders every live page once a day as a safety net, with and without the queue', () => {
    expect(DELIVERY_MAX_AGE_SECONDS).toBe(86400)
    expect(fieldOf(dependenciesOf(presetModuleConfig(playgroundOptions())), 'maxAgeSeconds')).toBe(
      DELIVERY_MAX_AGE_SECONDS,
    )
    expect(
      fieldOf(
        dependenciesOf(
          presetModuleConfig({ ...playgroundOptions(), features: ['eventsQueue', 'delivery', 'sanitizeSvg'] }),
        ),
        'maxAgeSeconds',
      ),
    ).toBe(DELIVERY_MAX_AGE_SECONDS)
  })

  it('switches the safety net off through a complete dependencies override with maxAgeSeconds null', () => {
    const off = { render: 'background', rendererReadsDocument: true, maxAgeSeconds: null }
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-delivery-static': { dependencies: off } },
    })
    expect(dependenciesOf(modules)).toEqual(off)
  })

  it("renders marked pages as queue jobs with the queue's own attempts and backoff", () => {
    const features: Feature[] = ['eventsQueue', 'delivery', 'sanitizeSvg']
    const defaults: unknown = eventsQueueModule.configSchema.parse({})
    expect(dependenciesOf(presetModuleConfig({ ...playgroundOptions(), features }))).toEqual({
      render: 'events',
      rendererReadsDocument: true,
      maxAgeSeconds: 86400,
      maxAttempts: fieldOf(defaults, 'maxAttempts'),
      backoffSeconds: fieldOf(defaults, 'backoffSeconds'),
    })
    expect(
      dependenciesOf(
        presetModuleConfig({
          ...playgroundOptions(),
          features,
          eventsQueue: { maxAttempts: 3, backoffSeconds: [1, 2] },
        }),
      ),
    ).toEqual({
      render: 'events',
      rendererReadsDocument: true,
      maxAgeSeconds: 86400,
      maxAttempts: 3,
      backoffSeconds: [1, 2],
    })
  })
})

describe('feature gating', () => {
  it('keeps only the always-on modules, ratelimit-memory among them, when no feature is enabled', () => {
    expect(moduleNames(presetModuleConfig({ ...playgroundOptions(), features: [] }))).toEqual([
      '@michaelthielemann/kestrel-blobstore-filesystem',
      '@michaelthielemann/kestrel-persistence-sqlite',
      '@michaelthielemann/kestrel-media-default',
      '@michaelthielemann/kestrel-authn-multi',
      '@michaelthielemann/kestrel-authz-roles',
      '@michaelthielemann/kestrel-content-default',
      '@michaelthielemann/kestrel-site-default',
      '@michaelthielemann/kestrel-validate-jsonschema',
      '@michaelthielemann/kestrel-events-inmemory',
      '@michaelthielemann/kestrel-events-direct',
      '@michaelthielemann/kestrel-ratelimit-memory',
    ])
  })

  it('names the sign-in pipelines in unlimitedPublicWrites of authz-roles when the pipeline changes set unlimitedLogin', () => {
    const authz = (options: PresetModuleConfigOptions) => configFor(presetModuleConfig(options), 'authz-roles')
    expect(
      fieldOf(
        authz({ ...playgroundOptions(), features: ['mfa'], pipelines: { unlimitedLogin: true } }),
        'unlimitedPublicWrites',
      ),
    ).toEqual(['login', 'setupSecondFactor'])
    expect(fieldOf(authz({ ...playgroundOptions(), features: ['mfa'] }), 'unlimitedPublicWrites')).toEqual([])
    expect(moduleNames(presetModuleConfig({ ...playgroundOptions(), pipelines: { unlimitedLogin: true } }))).toContain(
      '@michaelthielemann/kestrel-ratelimit-memory',
    )
  })

  it('adds exactly the modules a single feature requires', () => {
    const base = moduleNames(presetModuleConfig({ ...playgroundOptions(), features: [] }))
    const SANITIZE_SVG_MODULE = '@michaelthielemann/kestrel-sanitize-svg'
    const added: Record<string, string[]> = {}
    for (const feature of features) {
      const activeFeatures: Feature[] = feature === 'delivery' ? [feature, 'sanitizeSvg'] : [feature]
      added[feature] = moduleNames(presetModuleConfig({ ...playgroundOptions(), features: activeFeatures })).filter(
        (use) => !base.includes(use) && !(feature === 'delivery' && use === SANITIZE_SVG_MODULE),
      )
    }

    expect(added).toEqual({
      references: ['@michaelthielemann/kestrel-references-default'],
      links: ['@michaelthielemann/kestrel-links-default'],
      delivery: ['@michaelthielemann/kestrel-renderer-nuxt', '@michaelthielemann/kestrel-delivery-static'],
      redirects: ['@michaelthielemann/kestrel-redirects-default'],
      images: ['@michaelthielemann/kestrel-images-default'],
      replication: ['@michaelthielemann/kestrel-replication-sqlite'],
      ratelimit: [],
      audit: ['@michaelthielemann/kestrel-audit-persistence'],
      sanitizeSvg: ['@michaelthielemann/kestrel-sanitize-svg'],
      insights: ['@michaelthielemann/kestrel-insights'],
      revisions: ['@michaelthielemann/kestrel-revisions-default'],
      trash: [],
      presence: ['@michaelthielemann/kestrel-presence-memory'],
      inbox: ['@michaelthielemann/kestrel-inbox-default'],
      bulk: ['@michaelthielemann/kestrel-bulk-default'],
    })
  })

  it('takes the audit retention from the options and leaves the module config empty without it', () => {
    expect(configFor(presetModuleConfig({ ...playgroundOptions(), features: ['audit'] }), 'audit-persistence')).toEqual(
      {},
    )
    expect(
      configFor(
        presetModuleConfig({ ...playgroundOptions(), features: ['audit'], audit: { retentionDays: 365 } }),
        'audit-persistence',
      ),
    ).toEqual({ retentionDays: 365 })
  })

  it('takes the revisions retention from the options and the live states from the collection workflow', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['revisions'],
      revisions: { keep: 20, maxSnapshotBytes: 2048 },
    })
    expect(configFor(modules, 'revisions-default')).toEqual({
      keep: 20,
      maxSnapshotBytes: 2048,
      statusField: 'status',
      liveStatuses: ['published'],
    })
  })

  it('follows a custom workflow from collectionsUi instead of the status defaults', () => {
    const types: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: { slug: {}, status: {}, body: {}, state: { type: 'enum', options: ['hidden', 'listed'] } },
      },
    }
    const collectionsUi = { pages: { workflow: { field: 'state', live: 'listed', draft: 'hidden' } } }
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      model: { types },
      features: ['revisions'],
      collectionsUi,
    })
    expect(configFor(modules, 'revisions-default')).toEqual({ statusField: 'state', liveStatuses: ['listed'] })
  })

  it('refuses to guess when two collections disagree about their status field', () => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: {} } },
      news: { kind: 'multi', fields: { title: {}, state: { type: 'enum', options: ['hidden', 'listed'] } } },
    }
    const collectionsUi = { news: { workflow: { field: 'state', live: 'listed', draft: 'hidden' } } }
    expect(() =>
      presetModuleConfig({ ...playgroundOptions(), model: { types }, features: ['revisions'], collectionsUi }),
    ).toThrow(/one status field/)
  })

  const twoStatusFields = (override: Record<string, unknown>) => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: {} } },
      news: { kind: 'multi', fields: { title: {}, state: { type: 'enum', options: ['hidden', 'listed'] } } },
    }
    const collectionsUi = { news: { workflow: { field: 'state', live: 'listed', draft: 'hidden' } } }
    return presetModuleConfig({
      ...playgroundOptions(),
      model: { types },
      features: ['revisions'],
      collectionsUi,
      overrides: { '@michaelthielemann/kestrel-revisions-default': override },
    })
  }

  it('takes statusField and liveStatuses from the override when the collections disagree about their status field', () => {
    const modules = twoStatusFields({ statusField: 'status', liveStatuses: ['published'] })
    expect(configFor(modules, 'revisions-default')).toEqual({ statusField: 'status', liveStatuses: ['published'] })
  })

  it('names the missing setting when the override gives only one of the two', () => {
    expect(() => twoStatusFields({ statusField: 'status' })).toThrow(/one status field.*"liveStatuses" is missing/)
    expect(() => twoStatusFields({ liveStatuses: ['published'] })).toThrow(/one status field.*"statusField" is missing/)
  })

  it("leaves the module's own defaults in place when no collection declares a workflow", () => {
    const types: Record<string, CollectionModel> = { pages: { kind: 'multi', fields: { slug: {}, title: {} } } }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, features: ['revisions'] })
    expect(configFor(modules, 'revisions-default')).toEqual({})
  })
})

describe('derived blockAliases field', () => {
  it('adds a blockAliases field to a collection whose editor is blocks and which has a body field, without the consumer declaring it', () => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, title: {}, body: {} } },
    }
    const collectionsUi = { pages: { editor: 'blocks' as const } }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, collectionsUi })
    expect(fieldOf(configFor(modules, 'content-default'), 'types')).toEqual({
      pages: { kind: 'multi', fields: { slug: {}, title: {}, body: {}, blockAliases: { type: 'json' } } },
    })
  })

  it('does not add a blockAliases field to a fields-editor collection or one without a body field', () => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, title: {} } },
      authors: { kind: 'multi', fields: { name: {}, body: {} } },
    }
    const collectionsUi = { pages: { editor: 'fields' as const } }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, collectionsUi })
    const stored = fieldOf(configFor(modules, 'content-default'), 'types')
    expect(fieldOf(fieldOf(stored, 'pages'), 'fields')).not.toHaveProperty('blockAliases')
    expect(fieldOf(fieldOf(stored, 'authors'), 'fields')).not.toHaveProperty('blockAliases')
  })

  it('leaves an already-declared blockAliases field untouched instead of overwriting it', () => {
    const types: Record<string, CollectionModel> = {
      pages: {
        kind: 'multi',
        fields: { slug: {}, title: {}, body: {}, blockAliases: { type: 'json', required: true } },
      },
    }
    const collectionsUi = { pages: { editor: 'blocks' as const } }
    const modules = presetModuleConfig({ ...playgroundOptions(), model: { types }, collectionsUi })
    expect(fieldOf(fieldOf(fieldOf(configFor(modules, 'content-default'), 'types'), 'pages'), 'fields')).toEqual({
      slug: {},
      title: {},
      body: {},
      blockAliases: { type: 'json', required: true },
    })
  })
})

describe('secondary indexes of a collection', () => {
  const types = (indexes?: unknown): Record<string, CollectionModel> => ({
    pages: {
      kind: 'multi',
      fields: { slug: {}, title: {}, body: {}, status: {} },
      ...(indexes === undefined ? {} : { indexes: boundaryCast<readonly (readonly string[])[]>(indexes, 'json') }),
    },
    blog: { kind: 'multi', fields: { slug: {}, title: {} } },
  })

  it('hands the indexes a collection declares to content-default as its indexes, by collection, and keeps them out of the stored types', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      model: { types: types([['slug'], ['status', 'updatedAt']]) },
    })
    const content = configFor(modules, 'content-default')
    expect(fieldOf(content, 'indexes')).toEqual({ pages: [['slug'], ['status', 'updatedAt']] })
    expect(fieldOf(fieldOf(fieldOf(content, 'types'), 'pages'), 'indexes')).toBeUndefined()
  })

  it('hands the acknowledgements of the content model to content-default unchanged, each only when set', () => {
    const acknowledged = {
      renames: { pages: { summary: 'teaser' } },
      dropped: { pages: ['legacy'], old: true as const },
      droppedLocales: ['fr'],
    }
    const content = configFor(
      presetModuleConfig({ ...playgroundOptions(), model: { types: types(), ...acknowledged } }),
      'content-default',
    )
    expect(fieldOf(content, 'renames')).toEqual(acknowledged.renames)
    expect(fieldOf(content, 'dropped')).toEqual(acknowledged.dropped)
    expect(fieldOf(content, 'droppedLocales')).toEqual(['fr'])
    const only = configFor(
      presetModuleConfig({ ...playgroundOptions(), model: { types: types(), droppedLocales: ['fr'] } }),
      'content-default',
    )
    expect(only).not.toHaveProperty('renames')
    expect(only).not.toHaveProperty('dropped')
    const none = configFor(presetModuleConfig({ ...playgroundOptions(), model: { types: types() } }), 'content-default')
    for (const key of ['renames', 'dropped', 'droppedLocales']) expect(none).not.toHaveProperty(key)
  })

  it('writes no indexes key while no collection declares an index', () => {
    expect(
      configFor(presetModuleConfig({ ...playgroundOptions(), model: { types: types() } }), 'content-default'),
    ).not.toHaveProperty('indexes')
    expect(configFor(presetModuleConfig(playgroundOptions()), 'content-default')).not.toHaveProperty('indexes')
  })

  it('refuses an index that is not a non-empty list of field names', () => {
    for (const bad of [[[]], [['slug', 3]], ['slug'], [['']]]) {
      expect(() => presetModuleConfig({ ...playgroundOptions(), model: { types: types(bad) } })).toThrow(
        'presetModuleConfig: collection "pages" has indexes that are not lists of field names',
      )
    }
  })
})

describe('feature gating: events-queue and migrations', () => {
  it('replaces events-direct by events-queue with the eventsQueue feature and passes the option through, keeping the bus', () => {
    const names = moduleNames(
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['eventsQueue'],
        eventsQueue: { pollMs: 200, maxAttempts: 3 },
      }),
    )
    expect(names).toContain('@michaelthielemann/kestrel-events-queue')
    expect(names).toContain('@michaelthielemann/kestrel-events-inmemory')
    expect(names).not.toContain('@michaelthielemann/kestrel-events-direct')
    expect(
      configFor(
        presetModuleConfig({
          ...playgroundOptions(),
          features: ['eventsQueue'],
          eventsQueue: { pollMs: 200, maxAttempts: 3 },
        }),
        'events-queue',
      ),
    ).toEqual({ pollMs: 200, maxAttempts: 3, relayPipelines: [], lanes: {}, delayMs: {} })
    expect(
      configFor(presetModuleConfig({ ...playgroundOptions(), features: ['eventsQueue'] }), 'events-queue'),
    ).toEqual({ relayPipelines: [], lanes: {}, delayMs: {} })
  })

  it("selects publishPage and unpublishPage for the queue's relay when delivery is enabled", () => {
    const withDelivery = configFor(
      presetModuleConfig({ ...playgroundOptions(), features: ['eventsQueue', 'delivery', 'sanitizeSvg'] }),
      'events-queue',
    )
    expect(withDelivery).toEqual({
      relayPipelines: ['publishPage', 'unpublishPage'],
      lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] },
      delayMs: { refreshIndexes: 1000, refreshLlms: 3000 },
    })
  })

  it('selects no relay pipelines for the queue without delivery', () => {
    const withoutDelivery = configFor(
      presetModuleConfig({ ...playgroundOptions(), features: ['eventsQueue', 'images'] }),
      'events-queue',
    )
    expect(withoutDelivery).toEqual({ relayPipelines: [], lanes: { variants: ['generateImageVariants'] }, delayMs: {} })
  })

  it('passes the relay budget through next to the derived relay selection', () => {
    const withBudget = configFor(
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['eventsQueue', 'delivery', 'sanitizeSvg'],
        eventsQueue: { relayMs: 8000 },
      }),
      'events-queue',
    )
    expect(withBudget).toEqual({
      relayMs: 8000,
      relayPipelines: ['publishPage', 'unpublishPage'],
      lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] },
      delayMs: { refreshIndexes: 1000, refreshLlms: 3000 },
    })
  })

  it('moves publishPage into a lane of its own with publishInLane, keeps unpublishPage in the relay and passes the switch to no module', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['eventsQueue', 'delivery', 'sanitizeSvg'],
      eventsQueue: { publishInLane: true, relayMs: 8000 },
    })
    expect(configFor(modules, 'events-queue')).toEqual({
      relayMs: 8000,
      relayPipelines: ['unpublishPage'],
      lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'], publish: ['publishPage'] },
      delayMs: { refreshIndexes: 1000, refreshLlms: 3000 },
    })
    const off = configFor(
      presetModuleConfig({
        ...playgroundOptions(),
        features: ['eventsQueue', 'delivery', 'sanitizeSvg'],
        eventsQueue: { publishInLane: false },
      }),
      'events-queue',
    )
    expect(off).toEqual({
      relayPipelines: ['publishPage', 'unpublishPage'],
      lanes: { pages: ['republishOutput', 'refreshLlms'], indexes: ['refreshIndexes'] },
      delayMs: { refreshIndexes: 1000, refreshLlms: 3000 },
    })
  })

  it('refuses publishInLane without the eventsQueue or the delivery feature', () => {
    for (const features of [['delivery', 'sanitizeSvg'], ['eventsQueue']] as const) {
      expect(() =>
        presetModuleConfig({ ...playgroundOptions(), features: [...features], eventsQueue: { publishInLane: true } }),
      ).toThrow('eventsQueue.publishInLane needs the "eventsQueue" and "delivery" features')
    }
  })

  const published = { field: 'status', equals: 'published' }
  const liveWhen = {
    blog: published,
    departments: true,
    pages: published,
    redirects: true,
    settings: true,
    team: published,
  }

  it('appends migrations-default with the migrations the option carries', () => {
    const migration = { id: '0001-seed', collection: 'pages', up: () => undefined }
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['migrations'],
      migrations: { migrations: [migration], mode: 'check' },
    })

    expect(moduleNames(modules).at(-1)).toBe('@michaelthielemann/kestrel-migrations-default')
    expect(configFor(modules, 'migrations-default')).toEqual({ migrations: [migration], mode: 'check', liveWhen })
  })

  it('omits the migrations mode when the option leaves it out', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: ['migrations'],
      migrations: { migrations: [] },
    })

    expect(configFor(modules, 'migrations-default')).toEqual({ migrations: [], liveWhen })
  })
})

describe('site URL, sitemap, robots and llms', () => {
  it("takes the site URL from NUXT_PUBLIC_SITE_URL in its normalised form, at the top level of delivery-static's config", () => {
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://Example.test/de/')
    const modules = presetModuleConfig({ ...playgroundOptions(), llms: { full: false, headings: { pages: 'Seiten' } } })

    expect(configFor(modules, 'delivery-static')).toEqual({
      types: { pages: { omitHiddenBlocks: ['body'] }, blog: { omitHiddenBlocks: ['body'] } },
      prefix: 'site/',
      prefixPrimary: false,
      reservedPaths: ['/api', '/admin', '/media'],
      robots: { policy: 'disallow' },
      siteUrl: 'https://example.test/de',
      llms: { full: false, headings: { pages: 'Seiten' } },
      dependencies: { render: 'background', rendererReadsDocument: true, maxAgeSeconds: 86400, indexesDelayMs: 1000 },
    })
  })

  it("gives the same URLs as the sitemap's normalisation: the home page ends in a slash, every other page has none", () => {
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.test:443/de/')
    const siteUrl = fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'delivery-static'), 'siteUrl')
    expect(siteUrl).toBe(normalizeSiteUrl('https://example.test/de'))
    expect(pageUrl(typeof siteUrl === 'string' ? siteUrl : undefined, '/')).toBe('https://example.test/de/')
    expect(pageUrl(typeof siteUrl === 'string' ? siteUrl : undefined, '/about')).toBe('https://example.test/de/about')
  })

  it("gives every page's canonical URL exactly the sitemap <loc> for the same NUXT_PUBLIC_SITE_URL", () => {
    for (const raw of [
      'https://example.test',
      'https://Example.test/',
      'https://example.test:443/de/',
      'http://example.test:8080/base//',
    ]) {
      vi.stubEnv('NUXT_PUBLIC_SITE_URL', raw)
      const siteUrl = fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'delivery-static'), 'siteUrl')
      expect(typeof siteUrl).toBe('string')
      for (const path of ['/', '/about', '/en/about-us/team']) {
        expect(canonicalUrl(raw, path)).toBe(pageUrl(typeof siteUrl === 'string' ? siteUrl : undefined, path))
      }
    }
  })

  it('refuses llms.siteUrl, pointing at NUXT_PUBLIC_SITE_URL, and a NUXT_PUBLIC_SITE_URL that is not a site URL', () => {
    const moved = {
      ...playgroundOptions(),
      llms: boundaryCast<PresetModuleConfigOptions['llms']>({ siteUrl: 'https://example.test' }, 'json'),
    }
    expect(() => presetModuleConfig(moved)).toThrow(
      "presetModuleConfig: llms.siteUrl is gone – sitemap.xml, llms.txt and every page's canonical link, og:url and og:image take the site URL from NUXT_PUBLIC_SITE_URL; remove llms.siteUrl and set NUXT_PUBLIC_SITE_URL instead",
    )
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'example.test')
    expect(() => presetModuleConfig(playgroundOptions())).toThrow(
      'presetModuleConfig: NUXT_PUBLIC_SITE_URL "example.test" is not a site URL',
    )
  })

  it('reads NUXT_PUBLIC_SITE_URL only with the delivery feature, so a site without it starts whatever the variable holds', () => {
    for (const raw of ['https://user:secret@staging.example.test', 'https://example.test/?preview=1', 'example.test']) {
      vi.stubEnv('NUXT_PUBLIC_SITE_URL', raw)
      expect(() => presetModuleConfig({ ...playgroundOptions(), features: ['images'] })).not.toThrow()
    }
  })

  it('warns once at boot when delivery has no site URL, and not with one', () => {
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.test')
    clearHostWarnings()
    presetModuleConfig(playgroundOptions())
    expect(said('no site URL')).toEqual([])
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', '')
    presetModuleConfig(playgroundOptions())
    presetModuleConfig(playgroundOptions())
    expect(said('no site URL')).toEqual([
      'presetModuleConfig: NUXT_PUBLIC_SITE_URL is not set, so the site has no site URL: no sitemap.xml is written, llms.txt lists paths instead of URLs and pages carry no canonical link',
    ])
  })

  it('fills in robots.policy the way the bundled server sees NODE_ENV: allow in a production build, disallow otherwise, and says so', () => {
    clearHostWarnings()
    expect(fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'delivery-static'), 'robots')).toEqual({
      policy: 'disallow',
    })
    vi.stubEnv('NODE_ENV', 'production')
    const extra = ['Disallow: /preview/']
    expect(
      fieldOf(
        configFor(presetModuleConfig({ ...playgroundOptions(), robots: { extra } }), 'delivery-static'),
        'robots',
      ),
    ).toEqual({ policy: 'allow', extra })
    expect(said('robots.policy')).toEqual([
      'presetModuleConfig: robots.policy is not set, so robots.txt keeps crawlers out because this is not a production build',
      'presetModuleConfig: robots.policy is not set, so robots.txt allows crawlers because this is a production build',
    ])
    expect(hints('preset/robots-policy-unset')).toEqual([
      'set robots.policy or KESTREL_ROBOTS_POLICY',
      'set robots.policy or KESTREL_ROBOTS_POLICY',
    ])
  })

  it('takes a missing robots.policy from KESTREL_ROBOTS_POLICY without a warning and refuses another value there', () => {
    clearHostWarnings()
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('KESTREL_ROBOTS_POLICY', 'disallow')
    expect(fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'delivery-static'), 'robots')).toEqual({
      policy: 'disallow',
    })
    const extra = ['Disallow: /preview/']
    expect(
      fieldOf(
        configFor(presetModuleConfig({ ...playgroundOptions(), robots: { extra } }), 'delivery-static'),
        'robots',
      ),
    ).toEqual({ policy: 'disallow', extra })
    expect(
      fieldOf(
        configFor(presetModuleConfig({ ...playgroundOptions(), robots: { policy: 'disallow' } }), 'delivery-static'),
        'robots',
      ),
    ).toEqual({ policy: 'disallow' })
    expect(said('robots.policy')).toEqual([])
    vi.stubEnv('KESTREL_ROBOTS_POLICY', 'Allow')
    expect(() => presetModuleConfig(playgroundOptions())).toThrow(
      'kestrel.config: KESTREL_ROBOTS_POLICY must be "allow" or "disallow", not "Allow"',
    )
  })

  it('refuses an invalid KESTREL_ROBOTS_POLICY and warns that a valid one is ignored when robots.policy differs or robots is false', () => {
    clearHostWarnings()
    vi.stubEnv('KESTREL_ROBOTS_POLICY', 'Disallow')
    expect(() => presetModuleConfig({ ...playgroundOptions(), robots: { policy: 'allow' } })).toThrow(
      'kestrel.config: KESTREL_ROBOTS_POLICY must be "allow" or "disallow", not "Disallow"',
    )
    expect(() => presetModuleConfig({ ...playgroundOptions(), robots: false })).toThrow(
      'kestrel.config: KESTREL_ROBOTS_POLICY must be "allow" or "disallow", not "Disallow"',
    )
    vi.stubEnv('KESTREL_ROBOTS_POLICY', 'disallow')
    expect(
      fieldOf(
        configFor(
          presetModuleConfig({ ...playgroundOptions(), robots: { policy: 'allow', extra: ['Disallow: /preview/'] } }),
          'delivery-static',
        ),
        'robots',
      ),
    ).toEqual({ policy: 'allow', extra: ['Disallow: /preview/'] })
    expect(
      fieldOf(configFor(presetModuleConfig({ ...playgroundOptions(), robots: false }), 'delivery-static'), 'robots'),
    ).toBe(false)
    expect(said('KESTREL_ROBOTS_POLICY')).toEqual([
      'presetModuleConfig: KESTREL_ROBOTS_POLICY is "disallow" but is ignored, since the robots option of presetModuleConfig() sets robots.policy "allow"',
      'presetModuleConfig: KESTREL_ROBOTS_POLICY is "disallow" but is ignored, since the robots option of presetModuleConfig() is false and no robots.txt is written',
    ])
    expect(hints('preset/robots-env-ignored')).toEqual([
      'remove robots.policy to let the variable decide, or unset KESTREL_ROBOTS_POLICY',
      'remove robots: false to let the variable decide, or unset KESTREL_ROBOTS_POLICY',
    ])
    clearHostWarnings()
    expect(
      fieldOf(configFor(presetModuleConfig({ ...playgroundOptions(), robots: false }), 'delivery-static'), 'robots'),
    ).toBe(false)
    expect(
      fieldOf(
        configFor(presetModuleConfig({ ...playgroundOptions(), robots: { policy: 'disallow' } }), 'delivery-static'),
        'robots',
      ),
    ).toEqual({ policy: 'disallow' })
    expect(said('KESTREL_ROBOTS_POLICY')).toEqual([
      'presetModuleConfig: KESTREL_ROBOTS_POLICY is "disallow" but is ignored, since the robots option of presetModuleConfig() is false and no robots.txt is written',
    ])
    expect(hints('preset/robots-env-ignored')).toEqual([
      'remove robots: false to let the variable decide, or unset KESTREL_ROBOTS_POLICY',
    ])
  })

  it('keeps a robots.policy the project set in config and the one the preset derived in defaults, so the source stays readable', () => {
    clearHostWarnings()
    const deliveryOf = (modules: readonly ModuleEntry[]) =>
      modules.find((entry) => entry.use === '@michaelthielemann/kestrel-delivery-static')
    const own = deliveryOf(presetModuleConfig({ ...playgroundOptions(), robots: { policy: 'disallow' } }))
    expect(fieldOf(own?.config, 'robots')).toEqual({ policy: 'disallow' })
    expect(fieldOf(own?.defaults?.values, 'robots')).toBeUndefined()
    const derived = deliveryOf(
      presetModuleConfig({ ...playgroundOptions(), robots: { extra: ['Disallow: /preview/'] } }),
    )
    expect(fieldOf(derived?.config, 'robots')).toEqual({ extra: ['Disallow: /preview/'] })
    expect(fieldOf(derived?.defaults?.values, 'robots')).toEqual({ policy: 'disallow' })
    vi.stubEnv('KESTREL_ROBOTS_POLICY', 'allow')
    const fromEnv = deliveryOf(presetModuleConfig(playgroundOptions()))
    expect(fieldOf(fromEnv?.config, 'robots')).toBeUndefined()
    expect(fieldOf(fromEnv?.defaults?.values, 'robots')).toEqual({ policy: 'allow' })
  })

  it('drops the derived robots.policy when an override replaces robots, so the entry carries none', () => {
    clearHostWarnings()
    vi.stubEnv('KESTREL_ROBOTS_POLICY', 'disallow')
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-delivery-static': { robots: { extra: ['Disallow: /preview/'] } } },
    })
    const entry = modules.find((candidate) => candidate.use === '@michaelthielemann/kestrel-delivery-static')
    expect(fieldOf(entry?.defaults?.values, 'robots')).toBeUndefined()
    expect(fieldOf(entry?.config, 'robots')).toEqual({ extra: ['Disallow: /preview/'] })
  })

  it('gives delivery-static the prefixPrimary site-default gets, so exported paths, sitemap <loc> and _paths agree', () => {
    for (const prefixPrimary of [true, false, undefined]) {
      const modules = presetModuleConfig({
        ...playgroundOptions(),
        ...(prefixPrimary === undefined ? {} : { prefixPrimary }),
      })
      expect(fieldOf(configFor(modules, 'delivery-static'), 'prefixPrimary')).toBe(prefixPrimary ?? false)
      expect(fieldOf(configFor(modules, 'delivery-static'), 'prefixPrimary')).toBe(
        fieldOf(configFor(modules, 'site-default'), 'prefixPrimary'),
      )
    }
  })

  it('passes sitemap and robots through to delivery-static', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      sitemap: false,
      robots: { policy: 'disallow', extra: ['Disallow: /preview/'] },
    })
    expect(fieldOf(configFor(modules, 'delivery-static'), 'sitemap')).toBe(false)
    expect(fieldOf(configFor(modules, 'delivery-static'), 'robots')).toEqual({
      policy: 'disallow',
      extra: ['Disallow: /preview/'],
    })
    expect(
      fieldOf(configFor(presetModuleConfig({ ...playgroundOptions(), robots: false }), 'delivery-static'), 'robots'),
    ).toBe(false)
  })
})

describe('collection trash retention', () => {
  it('writes no retention into content-default without the trash feature', () => {
    expect(
      fieldOf(
        configFor(presetModuleConfig({ ...playgroundOptions(), features: [] }), 'content-default'),
        'trashRetentionDays',
      ),
    ).toBeUndefined()
  })

  it('keeps trashed entries 30 days by default once the feature is on', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['trash'] })
    expect(fieldOf(configFor(modules, 'content-default'), 'trashRetentionDays')).toBe(30)
  })

  it('takes the retention from the options', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), features: ['trash'], trash: { retentionDays: 7 } })
    expect(fieldOf(configFor(modules, 'content-default'), 'trashRetentionDays')).toBe(7)
  })

  it.each([0, -1, 1.5, Number.NaN])('refuses a retention of %s days', (retentionDays) => {
    expect(() => presetModuleConfig({ ...playgroundOptions(), features: ['trash'], trash: { retentionDays } })).toThrow(
      /retention/i,
    )
  })

  it('records no deleter unless the options ask for it', () => {
    const off = presetModuleConfig({ ...playgroundOptions(), features: ['trash'] })
    expect(fieldOf(configFor(off, 'content-default'), 'trashRecordsActor')).toBeUndefined()
    const on = presetModuleConfig({ ...playgroundOptions(), features: ['trash'], trash: { recordActor: true } })
    expect(fieldOf(configFor(on, 'content-default'), 'trashRecordsActor')).toBe(true)
  })
})

describe('media trash retention', () => {
  it('keeps trashed media 30 days by default', () => {
    expect(fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'media-default'), 'trashRetentionDays')).toBe(30)
  })

  it('passes another number of days on to media-default', () => {
    const modules = presetModuleConfig({ ...playgroundOptions(), media: { trashRetentionDays: 7 } })
    expect(fieldOf(configFor(modules, 'media-default'), 'trashRetentionDays')).toBe(7)
  })

  it('leaves the key out at 0, which turns the trash off', () => {
    const config = configFor(
      presetModuleConfig({ ...playgroundOptions(), media: { trashRetentionDays: 0 } }),
      'media-default',
    )
    expect(typeof config === 'object' && config !== null && 'trashRetentionDays' in config).toBe(false)
  })

  it('refuses a negative or fractional number of days', () => {
    for (const days of [-1, 1.5, Number.NaN]) {
      expect(
        () => presetModuleConfig({ ...playgroundOptions(), media: { trashRetentionDays: days } }),
        String(days),
      ).toThrow('presetModuleConfig: media.trashRetentionDays must be a whole number of days, 0 to turn the trash off')
    }
  })
})

describe('options', () => {
  it('overrides the media policy, the login bucket and the session settings', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      media: { maxBytes: 20971520, allowedTypes: ['image/*', 'video/*'], deniedTypes: ['text/html'] },
      ratelimit: { login: { limit: 3, windowSeconds: 120 } },
      session: { identifier: 'email', minPasswordLength: 12, sessionTtlSeconds: 3600, secureCookie: false },
      bootstrap: { username: 'root', passwordHash: PASSWORD_HASH, roles: ['admin', 'editor'] },
    })

    expect(configFor(modules, 'media-default')).toEqual({
      prefix: 'media/',
      publicPath: '/media',
      allowedTypes: ['image/*', 'video/*'],
      deniedTypes: ['text/html'],
      maxBytes: 20971520,
      maxPixels: 52000000,
      locales: ['de', 'en'],
      defaultLocale: 'de',
      publicCopy: { prefix: 'site/' },
      storageMigrations: 'check',
      trashRetentionDays: 30,
    })
    expect(configFor(modules, 'ratelimit-memory')).toEqual({
      buckets: {
        login: { limit: 3, windowSeconds: 120 },
        loginAccount: {
          limit: 10,
          windowSeconds: 300,
          maxBlockSeconds: 900,
          key: 'username',
          field: 'email',
          counts: 'failures',
          knownDevices: { limit: 10, windowSeconds: 300, maxBlockSeconds: 900 },
        },
        passwordCheck: { limit: 5, windowSeconds: 300, maxBlockSeconds: 900, key: 'identity', counts: 'failures' },
      },
      deviceCookies: { secretKey: deviceKeys().secretKey, secure: false },
    })
    expect(configFor(modules, 'authn-multi')).toEqual({
      identifier: 'email',
      minPasswordLength: 12,
      sessionTtlSeconds: 3600,
      secureCookie: false,
      bootstrap: { username: 'root', passwordHash: PASSWORD_HASH, roles: ['admin', 'editor'] },
      storageMigrations: 'check',
    })
  })

  it('passes session.idleTimeoutSeconds to authn-multi as its own setting, and leaves the key out without it', () => {
    const withLimit = presetModuleConfig({ ...playgroundOptions(), session: { idleTimeoutSeconds: 900 } })
    const entry = withLimit.find((candidate) => candidate.use === '@michaelthielemann/kestrel-authn-multi')
    expect(fieldOf(entry?.config, 'idleTimeoutSeconds')).toBe(900)
    expect(fieldOf(configFor(withLimit, 'authn-multi'), 'sessionTtlSeconds')).toBe(86400)
    expect(configFor(presetModuleConfig(playgroundOptions()), 'authn-multi')).not.toHaveProperty('idleTimeoutSeconds')
  })

  it('reserves the build assets path of the site for redirects instead of /_nuxt', () => {
    const own = presetModuleConfig({ ...playgroundOptions(), buildAssetsPath: '/site/assets' })
    expect(configFor(own, 'redirects-default')).toEqual({
      prefix: 'site/',
      reservedPaths: [
        '/api',
        '/admin',
        '/media',
        '/site/assets',
        '/__nuxt_island',
        '/__nuxt_error',
        '/_ipx',
        '/_preview',
      ],
      waitForDelivery: true,
    })

    vi.stubEnv('NUXT_APP_BUILD_ASSETS_DIR', '/assets/')
    const fromEnv = presetModuleConfig(playgroundOptions())
    expect(configFor(fromEnv, 'redirects-default')).toHaveProperty('reservedPaths', [
      '/api',
      '/admin',
      '/media',
      '/assets',
      '/__nuxt_island',
      '/__nuxt_error',
      '/_ipx',
      '/_preview',
    ])
  })

  it('publishes the redirect of a moved page after its delivery only when the site is delivered', () => {
    const undelivered = playgroundOptions()
    const kept = new Set<string>(['redirects', 'sanitizeSvg'])
    expect(
      configFor(
        presetModuleConfig({ ...undelivered, features: undelivered.features.filter((feature) => kept.has(feature)) }),
        'redirects-default',
      ),
    ).not.toHaveProperty('waitForDelivery')
    const own = presetModuleConfig({
      ...undelivered,
      overrides: { '@michaelthielemann/kestrel-redirects-default': { waitForDelivery: false } },
    })
    expect(configFor(own, 'redirects-default')).toHaveProperty('waitForDelivery', false)
  })

  it('refuses a build assets path that is not a path', () => {
    expect(() => presetModuleConfig({ ...playgroundOptions(), buildAssetsPath: 'assets' })).toThrow(/buildAssetsPath/)
    expect(() => presetModuleConfig({ ...playgroundOptions(), buildAssetsPath: '/' })).toThrow(/buildAssetsPath/)
  })

  it('merges overrides onto the derived config of the module they name, consumer keys winning', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: {
        '@michaelthielemann/kestrel-replication-sqlite': {
          prefix: 'database/',
          restoreOnStart: true,
          retentionSeconds: 604800,
        },
        '@michaelthielemann/kestrel-redirects-default': { prefix: 'static/' },
      },
    })

    expect(configFor(modules, 'replication-sqlite')).toEqual({
      file: DATABASE_FILE,
      prefix: 'database/',
      restoreOnStart: true,
      retentionSeconds: 604800,
    })
    expect(configFor(modules, 'redirects-default')).toEqual({
      prefix: 'static/',
      reservedPaths: ['/api', '/admin', '/media', '/_nuxt', '/__nuxt_island', '/__nuxt_error', '/_ipx', '/_preview'],
      waitForDelivery: true,
    })
    expect(configFor(modules, 'persistence-sqlite')).toEqual({ file: DATABASE_FILE })
    expect(moduleNames(modules)).toEqual(moduleNames(presetModuleConfig(playgroundOptions())))
  })

  it("leaves persistence-sqlite's acquireTimeoutMs unset, so a raised busyTimeoutMs is not capped by a fixed value", () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { busyTimeoutMs: 20000 } },
    })

    expect(configFor(modules, 'persistence-sqlite')).toEqual({ file: DATABASE_FILE, busyTimeoutMs: 20000 })
  })

  it('replaces a derived top-level key whole, so an override can remove a role the preset derived', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-authz-roles': { roles: { admin: ['*'] } } },
    })

    const authz = configFor(modules, 'authz-roles')
    expect(authz).toMatchObject({ roles: { admin: ['*'] } })
    const roles = fieldOf(authz, 'roles')
    expect(typeof roles === 'object' && roles !== null ? Object.keys(roles) : []).toEqual(['admin'])
  })

  it('keeps every other derived key of the module an override names one key of', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-delivery-static': { llms: { full: false } } },
    })

    expect(configFor(modules, 'delivery-static')).toMatchObject({
      dependencies: { render: 'background', rendererReadsDocument: true, maxAgeSeconds: 86400, indexesDelayMs: 1000 },
      llms: { full: false },
    })
  })

  it("takes the known-device budget and the device cookies' keys and lifetime from the ratelimit options", () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      ratelimit: {
        knownDevice: { limit: 4, windowSeconds: 120 },
        deviceCookies: { secretKey: 'ab'.repeat(32), previousSecretKeys: ['cd'.repeat(32)], maxAgeSeconds: 3600 },
      },
    })
    const config = configFor(modules, 'ratelimit-memory')
    expect(fieldOf(fieldOf(config, 'buckets'), 'loginAccount')).toMatchObject({
      knownDevices: { limit: 4, windowSeconds: 120 },
    })
    expect(fieldOf(config, 'deviceCookies')).toEqual({
      secretKey: 'ab'.repeat(32),
      previousSecretKeys: ['cd'.repeat(32)],
      maxAgeSeconds: 3600,
      secure: true,
    })
  })

  it("signs the device cookies with the second factor's keys when the mfa feature is on and no device key is given", () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: [...features, 'mfa'],
      mfa: { secretKey: 'cd'.repeat(32), previousSecretKeys: ['ef'.repeat(32)] },
    })
    expect(fieldOf(configFor(modules, 'ratelimit-memory'), 'deviceCookies')).toEqual({
      secretKey: 'cd'.repeat(32),
      previousSecretKeys: ['ef'.repeat(32)],
      secure: true,
    })
    expect(configFor(modules, 'mfa-totp')).toMatchObject({
      secretKey: 'cd'.repeat(32),
      previousSecretKeys: ['ef'.repeat(32)],
    })
  })

  it("falls back to the schema default, not the preset's, when an override sets a key to undefined", () => {
    const withPreset = fieldOf(configFor(presetModuleConfig(playgroundOptions()), 'ratelimit-memory'), 'buckets')
    expect(withPreset).toEqual({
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

    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-ratelimit-memory': { buckets: undefined } },
    })
    const overridden = fieldOf(configFor(modules, 'ratelimit-memory'), 'buckets')
    expect(overridden).not.toEqual({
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

  it('throws naming a module the overrides address that the built list does not contain', () => {
    const options = {
      ...playgroundOptions(),
      features: [],
      overrides: { '@michaelthielemann/kestrel-replication-sqlite': { prefix: 'database/' } },
    }

    expect(() => presetModuleConfig(options)).toThrow(
      'presetModuleConfig: overrides name module "@michaelthielemann/kestrel-replication-sqlite" which is not enabled',
    )
  })

  it('throws naming a required option that is missing', () => {
    for (const name of ['dataDir', 'blobstore', 'model', 'features', 'roles', 'bootstrap'] as const) {
      const options = { ...playgroundOptions(), [name]: undefined }
      expect(() => presetModuleConfig(options)).toThrow(`presetModuleConfig: option "${name}" is required`)
    }
  })

  it('throws naming migrations when the feature is on without them', () => {
    const enabled: readonly Feature[] = ['migrations']
    expect(() => presetModuleConfig({ ...playgroundOptions(), features: enabled })).toThrow(
      'presetModuleConfig: option "migrations" is required',
    )
  })
})

describe('presetModuleConfig: the accept option of a media field override', () => {
  it('throws, naming the collection and the field, for a list entry that is not a media type', () => {
    const types: Record<string, CollectionModel> = {
      pages: { kind: 'multi', fields: { slug: {}, status: {}, body: {}, clip: { type: 'ref', to: 'media' } } },
    }
    const collectionsUi = boundaryCast<PresetModuleConfigOptions['collectionsUi']>(
      { pages: { fieldOverrides: { clip: { options: { accept: ['video/*', '*/*'] } } } } },
      'json',
    )
    expect(() => presetModuleConfig({ ...playgroundOptions(), model: { types }, collectionsUi })).toThrow(
      'presetModuleConfig: collectionsUi "pages" field "clip" accept entry "*/*" is not a media type',
    )
  })
})

describe('presetModuleConfig: the pixel limit of uploaded images', () => {
  it('equals the default of images-default, which the preset leaves unset', () => {
    const modules = presetModuleConfig(playgroundOptions())

    expect(fieldOf(configFor(modules, 'media-default'), 'maxPixels')).toBe(DEFAULT_LIMIT_INPUT_PIXELS)
    expect(
      modules.find((entry) => entry.use === '@michaelthielemann/kestrel-images-default')?.defaults?.values,
    ).not.toHaveProperty('limitInputPixels')
  })

  it('follows a limitInputPixels override of images-default', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-images-default': { limitInputPixels: 20_000_000 } },
    })

    expect(fieldOf(configFor(modules, 'media-default'), 'maxPixels')).toBe(20_000_000)
    expect(fieldOf(configFor(modules, 'images-default'), 'limitInputPixels')).toBe(20_000_000)
  })

  it('lets an override of media-default set maxPixels on its own', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      overrides: { '@michaelthielemann/kestrel-media-default': { maxPixels: 10_000_000 } },
    })

    expect(fieldOf(configFor(modules, 'media-default'), 'maxPixels')).toBe(10_000_000)
  })

  it('sets no maxPixels without the images feature', () => {
    const modules = presetModuleConfig({
      ...playgroundOptions(),
      features: features.filter((feature) => feature !== 'images'),
    })

    expect(fieldOf(configFor(modules, 'media-default'), 'maxPixels')).toBeUndefined()
  })
})

describe('presetModuleConfig: the live condition of content-default', () => {
  it("states the workflow's live status for the pages and each mounted collection, the same as the site-default routes", () => {
    const modules = presetModuleConfig(playgroundOptions())
    const routes = fieldOf(configFor(modules, 'site-default'), 'routes')
    const liveWhen = fieldOf(configFor(modules, 'content-default'), 'liveWhen')

    expect(liveWhen).toEqual({ pages: { status: 'published' }, blog: { status: 'published' } })
    expect(liveWhen).toEqual({
      pages: fieldOf(fieldOf(routes, 'pages'), 'liveWhen'),
      blog: fieldOf(fieldOf(routes, 'blog'), 'liveWhen'),
    })
  })

  it("hands the unfilteredPipelines of a collection's UI entry to content-default", () => {
    const collectionsUi = boundaryCast<PresetModuleConfigOptions['collectionsUi']>(
      { pages: { label: { singular: 'Page', plural: 'Pages' }, unfilteredPipelines: ['exportPages'] } },
      'json',
    )
    const modules = presetModuleConfig({ ...playgroundOptions(), collectionsUi })

    expect(fieldOf(configFor(modules, 'content-default'), 'unfilteredPipelines')).toEqual({ pages: ['exportPages'] })
  })
})
