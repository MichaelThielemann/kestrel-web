import { versioned } from './__fixtures__/versioned'
import { rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, toNodeListener } from 'h3'
import { boot, defineConfig, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { CollectionModel } from '#kestrel/pipelines'
import fieldTypes from '../../../playground/shared/field-types'
import { contentModel, contentTypes } from '../../../playground/shared/model'
import { ADMIN_PASSWORD_HASH } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const workflow = { field: 'state', live: 'live', draft: 'entwurf' }

describe('a workflow on a field not named status, over HTTP', () => {
  let appRoot = ''
  let kestrel: Kestrel | undefined
  let server: Server | undefined
  let base = ''
  let token = ''

  async function call(
    method: string,
    path: string,
    auth: boolean,
    body?: unknown,
  ): Promise<{ status: number; text: string }> {
    const headers: Record<string, string> = {
      ...(auth ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    }
    const target = auth
      ? await versioned(method, path, async (read) => {
          const answer = await call('GET', read, true)
          return { status: answer.status, json: answer.text === '' ? undefined : JSON.parse(answer.text) }
        })
      : path
    const response = await fetch(`${base}/api${target}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, text: await response.text() }
  }

  async function create(title: string, state: string): Promise<string> {
    const created = await call('POST', '/news', true, { title, state })
    expect(created.status, created.text).toBe(200)
    const answer: unknown = JSON.parse(created.text)
    return String(typeof answer === 'object' && answer !== null ? Reflect.get(answer, 'id') : '')
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-renamed-workflow-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    const news: CollectionModel = {
      kind: 'multi',
      fields: { title: { type: 'text' }, state: { type: 'enum', options: ['entwurf', 'live'] } },
    }
    const notice: CollectionModel = {
      kind: 'single',
      fields: { message: { type: 'text' }, state: { type: 'enum', options: ['entwurf', 'live'] } },
    }
    const types: Record<string, CollectionModel> = { ...contentTypes, news, notice }
    const label = { singular: 'Item', plural: 'Items' }
    const collectionsUi = { news: { label, workflow }, notice: { label, workflow } }
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { ...contentModel, types },
      features: [],
      collectionsUi,
      fieldTypes,
      roles: {
        roles: { admin: ['*'] },
        anonymous: ['pages.read', 'blog.read', 'settings.read', 'news.read', 'notice.read'],
      },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
    })
    const preset = definePreset({ modules, features: [], collections: types, collectionsUi, fieldTypes })
    const config = defineConfig({ modules, triggers: preset.triggers, http: null })
    kestrel = await boot({
      config,
      modules: presetModules(config.modules),
      pipelines: preset.pipelines,
      logger: silentLogger,
    })
    await kestrel.start()
    const app = createApp()
    app.use(createKestrelHandler(kestrel, { mountPath: '/api' }))
    server = createServer(toNodeListener(app))
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done))
    const address = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
    const login = await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'change-me' }),
    })
    const answer: unknown = await login.json()
    token = String(typeof answer === 'object' && answer !== null ? Reflect.get(answer, 'token') : '')
  }, 60_000)

  afterAll(async () => {
    await new Promise<void>((done) => {
      server?.closeAllConnections()
      server?.close(() => done())
    })
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('lists only the live entries to an anonymous caller', async () => {
    await create('Harbour festival', 'live')
    await create('Lantern walk', 'entwurf')

    const listed = await call('GET', '/news', false)
    expect(listed.status, listed.text).toBe(200)
    expect(listed.text).toContain('Harbour festival')
    expect(listed.text).not.toContain('Lantern walk')
  })

  it('reads a live entry and hides a draft from an anonymous caller', async () => {
    const live = await create('Market day', 'live')
    const draft = await create('Night swim', 'entwurf')

    const read = await call('GET', `/news/${live}`, false)
    expect(read.status, read.text).toBe(200)
    expect(read.text).toContain('Market day')

    const hidden = await call('GET', `/news/${draft}`, false)
    expect(hidden.status).toBe(404)
    expect(hidden.text).not.toContain('Night swim')
    expect((await call('GET', `/admin/news/${draft}`, true)).text).toContain('Night swim')
  })

  it('serves a single collection only once it is live', async () => {
    expect((await call('PUT', '/notice', true, { message: 'Doors open at nine', state: 'entwurf' })).status).toBe(200)
    expect((await call('GET', '/notice', false)).status).toBe(404)

    expect((await call('PUT', '/notice', true, { message: 'Doors open at nine', state: 'live' })).status).toBe(200)
    const published = await call('GET', '/notice', false)
    expect(published.status, published.text).toBe(200)
    expect(published.text).toContain('Doors open at nine')
  })
})
