import { existsSync, readdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boot, defineConfig, silentLogger } from '@michaelthielemann/kestrel'
import type { Kestrel, ModuleDefinition } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { ok } from '@michaelthielemann/kestrel/result'
import rendererNuxt from '@michaelthielemann/kestrel-renderer-nuxt'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { CollectionModel, Feature } from '#kestrel/pipelines'
import { contentModel, contentTypes } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { ADMIN_PASSWORD_HASH } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const rendererStub: ModuleDefinition = {
  ...rendererNuxt,
  setup: () =>
    Promise.resolve({
      formats: () => ['html'],
      render: () =>
        Promise.resolve(ok({ data: '<html><body>ok</body></html>', contentType: 'text/html', extension: 'html' })),
    }),
}

const features: readonly Feature[] = ['references', 'links', 'delivery', 'sanitizeSvg', 'revisions']
const LIVE = 'finished'
const types: Record<string, CollectionModel> = {
  ...contentTypes,
  pages: {
    ...contentTypes.pages,
    fields: {
      ...contentTypes.pages.fields,
      status: { type: 'enum', options: ['draft', LIVE, 'published'], required: true, localized: true },
    },
  },
}
const collectionsUi = {
  pages: { label: { singular: 'Page', plural: 'Pages' }, workflow: { field: 'status', live: LIVE, draft: 'draft' } },
}

function asRecord(value: unknown): Record<string, unknown> {
  return boundaryCast<Record<string, unknown>>(value, 'host')
}

describe('delivery without the workflow feature, with another live state in collectionsUi', () => {
  let appRoot = ''
  let kestrel: Kestrel
  let admin: Record<string, string>

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-live-state-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { ...contentModel, types },
      features,
      collectionsUi,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
    })
    const preset = definePreset({ modules, features, collections: types, collectionsUi, fieldTypes })
    const config = defineConfig({ modules, triggers: preset.triggers, http: null })
    kestrel = await boot({
      config: { ...config, http: null },
      modules: presetModules(config.modules, { '@michaelthielemann/kestrel-renderer-nuxt': rendererStub }),
      pipelines: preset.pipelines,
      logger: silentLogger,
    })
    await kestrel.start()
    const run = await kestrel.run('login', {
      trigger: { kind: 'http', name: 'POST /login' },
      body: { username: 'admin', password: 'change-me' },
    })
    admin = { authorization: `Bearer ${String(asRecord(run.result).token)}` }
  }, 60_000)

  afterAll(async () => {
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  async function createPage(slug: string, status: string): Promise<void> {
    const created = await kestrel.run('createPage', {
      trigger: { kind: 'http', name: 'POST /pages' },
      headers: admin,
      body: { locale: 'de', slug, title: slug, status, body: [], accent: '#123456' },
    })
    expect(created.status, created.error).toBe(200)
  }

  function exported(slug: string): boolean {
    const site = resolve(appRoot, 'blobs', 'site')
    return (
      existsSync(site) && readdirSync(site, { recursive: true, encoding: 'utf8' }).some((path) => path.includes(slug))
    )
  }

  it('renders the page in the live state and not the one in "published"', async () => {
    await createPage('in-finished', LIVE)
    await createPage('in-published', 'published')

    expect(exported('in-finished')).toBe(true)
    expect(exported('in-published')).toBe(false)
  })
})
