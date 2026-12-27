import { rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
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

const features: readonly Feature[] = [
  'references',
  'links',
  'delivery',
  'sanitizeSvg',
  'revisions',
  'workflow',
  'trash',
]
const LIVE = 'online'
const types: Record<string, CollectionModel> = {
  ...contentTypes,
  pages: {
    ...contentTypes.pages,
    fields: {
      ...contentTypes.pages.fields,
      status: { type: 'enum', options: ['draft', LIVE], required: true, localized: true },
    },
  },
}
const collectionsUi = {
  pages: {
    label: { singular: 'Page', plural: 'Pages' },
    workflow: { field: 'status', live: LIVE, draft: 'draft' },
    workflowLabels: { states: { [LIVE]: { de: 'Online', en: 'Online' } } },
  },
}

function asRecord(value: unknown): Record<string, unknown> {
  return boundaryCast<Record<string, unknown>>(value, 'host')
}

describe('restoring from the trash with the workflow feature', () => {
  let appRoot = ''
  let kestrel: Kestrel
  let admin: Record<string, string>
  let editor: Record<string, string>
  let publisher: Record<string, string>

  async function login(username: string, password: string): Promise<Record<string, string>> {
    const run = await kestrel.run('login', {
      trigger: { kind: 'http', name: 'POST /login' },
      body: { username, password },
    })
    return { authorization: `Bearer ${String(asRecord(run.result).token)}` }
  }

  async function createUser(username: string, roles: string[]): Promise<Record<string, string>> {
    const created = await kestrel.run('createUser', {
      trigger: { kind: 'http', name: 'POST /users' },
      headers: admin,
      body: { username, password: 'correct horse battery staple', roles },
    })
    expect(created.status).toBe(200)
    return login(username, 'correct horse battery staple')
  }

  async function read(id: string, locale: string): Promise<Record<string, unknown>> {
    const run = await kestrel.run('readAnyPage', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id' },
      headers: admin,
      params: { id },
      query: { locale },
    })
    return asRecord(run.result)
  }

  async function livePage(slug: string): Promise<string> {
    const created = await kestrel.run('createPage', {
      trigger: { kind: 'http', name: 'POST /pages' },
      headers: publisher,
      body: { locale: 'de', slug, title: 'Harbour', status: 'draft', body: [], accent: '#123456' },
    })
    expect(created.status, created.error).toBe(200)
    const id = String(asRecord(created.result).id)
    const published = await kestrel.run('transitionPagePublish', {
      trigger: { kind: 'http', name: 'POST /admin/pages/:id/transitions/publish' },
      headers: publisher,
      params: { id },
      query: { locale: 'de', expectedUpdatedAt: String((await read(id, 'de')).updatedAt) },
      body: {},
    })
    expect(published.status, published.error).toBe(200)
    return id
  }

  async function trashed(id: string): Promise<string> {
    const list = await kestrel.run('listPagesTrash', {
      trigger: { kind: 'http', name: 'GET /admin/pages/trash' },
      headers: admin,
      query: {},
    })
    const items = asRecord(list.result).items
    const entry = Array.isArray(items) ? items.map(asRecord).find((item) => item.documentId === id) : undefined
    if (entry === undefined) throw new Error(`no trash entry for ${id}: ${JSON.stringify(list.result)}`)
    return String(entry.id)
  }

  function restore(
    entry: string,
    headers: Record<string, string>,
    pipeline = 'restorePageFromTrash',
    extra: Record<string, string> = {},
  ): ReturnType<Kestrel['run']> {
    return kestrel.run(pipeline, {
      trigger: {
        kind: 'http',
        name: `POST /admin/pages/trash/:entry/${pipeline === 'restorePageFromTrash' ? 'restore' : 'restore-translation'}`,
      },
      headers,
      params: { entry },
      query: { confirmed: 'true', ...extra },
      body: {},
    })
  }

  async function remove(id: string): Promise<void> {
    const removed = await kestrel.run('deletePage', {
      trigger: { kind: 'http', name: 'DELETE /pages/:id' },
      headers: admin,
      params: { id },
    })
    expect(removed.status, removed.error).toBe(200)
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-workflow-trash-')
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
      roles: {
        roles: {
          admin: ['*'],
          editor: ['pages.read', 'pages.write', 'pages.manage'],
          publisher: ['pages.read', 'pages.write', 'pages.manage', 'pages.publish'],
        },
        anonymous: ['media.read'],
      },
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
    admin = await login('admin', 'change-me')
    editor = await createUser('editor', ['editor'])
    publisher = await createUser('publisher', ['publisher'])
  }, 60_000)

  afterAll(async () => {
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    if (appRoot !== '') rmSync(appRoot, { recursive: true, force: true })
  })

  it('brings a once-live page back as a draft for a caller without the publish right, even when the restore is confirmed', async () => {
    const id = await livePage('trash-editor')
    await remove(id)
    const run = await restore(await trashed(id), editor)
    expect(run.status, run.error).toBe(200)
    expect((await read(id, 'de')).status).toBe('draft')
  })

  it('brings a once-live page back live for a caller who holds the publish right', async () => {
    const id = await livePage('trash-publisher')
    await remove(id)
    const run = await restore(await trashed(id), publisher)
    expect(run.status, run.error).toBe(200)
    expect((await read(id, 'de')).status).toBe(LIVE)
  })

  it('asks before it brings an entry back without a field the site no longer has, and names the state it replaced', async () => {
    const id = await livePage('trash-gone')
    await remove(id)
    const db = new DatabaseSync(join(appRoot, 'kestrel.db'), { timeout: 5000 })
    db.prepare(`UPDATE "content_trash" SET "fields" = json_patch("fields", ?) WHERE "documentId" = ?`).run(
      JSON.stringify({ kicker: 'New in the harbour', status: 'legal' }),
      id,
    )
    db.close()
    const entry = await trashed(id)

    const asked = await restore(entry, publisher)
    expect(asked.status, asked.error).toBe(409)
    expect(asked.error).toContain('"kicker"')
    expect(asked.error).not.toContain('New in the harbour')

    const run = await restore(entry, publisher, 'restorePageFromTrash', { omitFields: 'kicker' })
    expect(run.status, run.error).toBe(200)
    expect(asRecord(run.result)._replaced).toEqual([
      { locale: 'de', path: '/status', value: 'legal', written: 'draft' },
    ])
    expect((await read(id, 'de')).status).toBe('draft')
  })

  it('puts a removed translation back through the guard in the state it was taken offline in', async () => {
    const id = await livePage('trash-translation')
    const english = await kestrel.run('updatePage', {
      trigger: { kind: 'http', name: 'PATCH /pages/:id' },
      headers: publisher,
      params: { id },
      query: { expectedUpdatedAt: String((await read(id, 'de')).updatedAt) },
      body: { locale: 'en', title: 'Harbour', slug: 'trash-translation-en', body: [] },
    })
    expect(english.status, english.error).toBe(200)
    const online = await kestrel.run('transitionPagePublish', {
      trigger: { kind: 'http', name: 'POST /admin/pages/:id/transitions/publish' },
      headers: publisher,
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: String((await read(id, 'en')).updatedAt) },
      body: {},
    })
    expect(online.status, online.error).toBe(200)
    const offline = await kestrel.run('transitionPageUnpublish', {
      trigger: { kind: 'http', name: 'POST /admin/pages/:id/transitions/unpublish' },
      headers: publisher,
      params: { id },
      query: { locale: 'en', expectedUpdatedAt: String((await read(id, 'en')).updatedAt) },
      body: {},
    })
    expect(offline.status, offline.error).toBe(200)
    const removed = await kestrel.run('deletePageTranslation', {
      trigger: { kind: 'http', name: 'DELETE /pages/:id/translations/:locale' },
      headers: admin,
      params: { id, locale: 'en' },
      query: { expectedUpdatedAt: String((await read(id, 'en')).updatedAt) },
    })
    expect(removed.status, removed.error).toBe(200)
    const run = await restore(await trashed(id), editor, 'restorePageTranslationFromTrash', {
      expectedUpdatedAt: String((await read(id, 'de')).updatedAt),
    })
    expect(run.status, run.error).toBe(200)
    expect((await read(id, 'en')).status).toBe('draft')
  })
})
