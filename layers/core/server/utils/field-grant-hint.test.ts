import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { boot, defineConfig, KestrelBootError } from '@michaelthielemann/kestrel'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import { fieldGrantHint, withFieldGrantHint } from './field-grant-hint'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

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
  news: {
    kind: 'multi',
    fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'published'] } },
  },
} as const

const appRoot = tempDir('kestrel-web-grant-hint-')
afterAll(() => rmSync(appRoot, { recursive: true, force: true }))
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('fieldGrantHint against authz-roles', () => {
  it('recognises the boot error authz-roles throws for a grant no pipeline cuts, so a changed message there fails this test', async () => {
    vi.stubEnv(
      'KESTREL_BLOCK_SCHEMA',
      fileURLToPath(new URL('../../pipelines/__fixtures__/pages.body.json', import.meta.url)),
    )
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { types },
      features: [],
      roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'settings.read', 'news.read', 'media.read'] },
      bootstrap: {
        username: 'admin',
        passwordHash:
          'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
      },
      overrides: { '@michaelthielemann/kestrel-persistence-sqlite': { file: ':memory:' } },
    })
    const composed = definePreset({
      modules,
      features: [],
      collections: types,
      exclude: ['downloadMedia', 'serveMediaFile'],
    })
    const config = defineConfig({ modules, triggers: composed.triggers, http: null })
    const failure = await boot({ config, modules: presetModules(config.modules), pipelines: composed.pipelines }).then(
      () => undefined,
      (err: unknown) => err,
    )
    if (!(failure instanceof KestrelBootError)) throw new Error('expected the boot to fail with a boot error')
    expect(fieldGrantHint(failure.module, failure.reason)).toContain('"mediaFile": pass the same exclude and overrides')
  })
})

describe('withFieldGrantHint', () => {
  it('adds, to a grant no pipeline cuts, the options both preset functions need', () => {
    const err = new KestrelBootError(
      'authz/roles',
      'attach() threw: authz/roles: anonymousFields grants fields of "news", but no pipeline ends with authz.fields:news',
      'attach-failed',
    )
    const hinted = withFieldGrantHint(err)
    expect(hinted).toBeInstanceOf(KestrelBootError)
    if (!(hinted instanceof KestrelBootError)) throw new Error('expected a boot error')
    expect(hinted.module).toBe('authz/roles')
    expect(hinted.code).toBe('attach-failed')
    expect(hinted.reason).toContain('anonymousFields grants fields of "news"')
    expect(hinted.reason).toContain(
      '"news": pass the same exclude and overrides to presetModuleConfig({ pipelines }) and definePreset()',
    )
  })

  it('names every such resource once', () => {
    const reason = [
      'attach() threw: authz/roles: anonymousFields grants fields of "news", but no pipeline ends with authz.fields:news',
      'authz/roles: anonymousFields grants fields of "redirects", but no pipeline ends with authz.fields:redirects',
    ].join('\n')
    const hinted = withFieldGrantHint(new KestrelBootError('authz/roles', reason, 'attach-failed'))
    expect(hinted instanceof KestrelBootError ? hinted.reason : '').toContain(
      '"news", "redirects": pass the same exclude',
    )
  })

  it('returns any other error unchanged', () => {
    const other = new KestrelBootError(
      'authz/roles',
      'attach() threw: authz/roles: pipeline "getMedia" answers anonymous callers but does not end with authz.fields:<resource>?shape=item',
      'attach-failed',
    )
    expect(withFieldGrantHint(other)).toBe(other)
    const plain = new Error('boom')
    expect(withFieldGrantHint(plain)).toBe(plain)
  })
})
