import { existsSync, readdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boot, defineConfig, isOk, silentLogger } from '@michaelthielemann/kestrel'
import type { Kestrel, ModuleDefinition } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { ok } from '@michaelthielemann/kestrel/result'
import { EVENTS } from '@michaelthielemann/kestrel-contracts/events'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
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
  'inbox',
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

describe('the workflow feature on a booted preset', () => {
  let appRoot = ''
  let kestrel: Kestrel
  let admin: Record<string, string>
  let editor: Record<string, string>
  let publisher: Record<string, string>
  const heard: Record<string, unknown>[] = []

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

  async function createPage(slug: string): Promise<string> {
    const created = await kestrel.run('createPage', {
      trigger: { kind: 'http', name: 'POST /pages' },
      headers: editor,
      body: { locale: 'de', slug, title: 'Harbour', status: 'draft', body: [], accent: '#123456' },
    })
    expect(created.status, created.error).toBe(200)
    return String(asRecord(created.result).id)
  }

  async function updatedAt(id: string): Promise<number> {
    const read = await kestrel.run('readAnyPage', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id' },
      headers: admin,
      params: { id },
      query: { locale: 'de' },
    })
    return Number(asRecord(read.result).updatedAt)
  }

  async function transition(
    name: string,
    id: string,
    headers: Record<string, string>,
    body: Record<string, unknown> = {},
  ): ReturnType<Kestrel['run']> {
    const pipeline = `transitionPage${name.charAt(0).toUpperCase()}${name.slice(1)}`
    return kestrel.run(pipeline, {
      trigger: { kind: 'http', name: `POST /admin/pages/:id/transitions/${name}` },
      headers,
      params: { id },
      query: { locale: 'de', expectedUpdatedAt: String(await updatedAt(id)) },
      body,
    })
  }

  function exported(): string[] {
    const site = resolve(appRoot, 'blobs', 'site')
    return existsSync(site) ? readdirSync(site, { recursive: true, encoding: 'utf8' }) : []
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-workflow-')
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
          reader: ['pages.read'],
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
    kestrel.contracts.find(EVENTS)?.on('page.updated', (_name, data) => {
      heard.push(asRecord(data))
      return Promise.resolve()
    })
  }, 60_000)

  afterAll(async () => {
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('lets a role that may write but not publish edit a draft and refuses it every way of going live', async () => {
    const id = await createPage('not-yet')
    const saved = await kestrel.run('updatePage', {
      trigger: { kind: 'http', name: 'PATCH /pages/:id' },
      headers: editor,
      params: { id },
      query: { expectedUpdatedAt: String(await updatedAt(id)) },
      body: { locale: 'de', title: 'Harbour at night' },
    })
    expect(saved.status, saved.error).toBe(200)

    const viaSave = await kestrel.run('updatePage', {
      trigger: { kind: 'http', name: 'PATCH /pages/:id' },
      headers: editor,
      params: { id },
      query: { expectedUpdatedAt: String(await updatedAt(id)) },
      body: { locale: 'de', status: LIVE },
    })
    expect(viaSave.status).toBe(409)

    const viaTransition = await transition('publish', id, editor)
    expect(viaTransition.status).toBe(403)

    const read = await kestrel.run('readAnyPage', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id' },
      headers: admin,
      params: { id },
      query: { locale: 'de' },
    })
    expect(asRecord(read.result).status).toBe('draft')
  })

  it('refuses a transition without the version the editor read, or with an older one, and leaves the state alone', async () => {
    const id = await createPage('version-check')
    const run = (query: Record<string, string>): ReturnType<Kestrel['run']> =>
      kestrel.run('transitionPagePublish', {
        trigger: { kind: 'http', name: 'POST /admin/pages/:id/transitions/publish' },
        headers: publisher,
        params: { id },
        query,
        body: {},
      })
    const stored = await updatedAt(id)
    expect((await run({ locale: 'de' })).status).toBe(400)
    const stale = await run({ locale: 'de', expectedUpdatedAt: String(stored - 1) })
    expect(stale.status).toBe(409)
    expect(asRecord(asRecord(stale.details)).reason ?? asRecord(stale).reason).toBeDefined()
    const read = await kestrel.run('readAnyPage', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id' },
      headers: admin,
      params: { id },
      query: { locale: 'de' },
    })
    expect(asRecord(read.result).status).toBe('draft')
    expect((await run({ locale: 'de', expectedUpdatedAt: String(stored) })).status).toBe(200)
  })

  it('renders a page once a transition puts it in the live state and withdraws it when another takes it out', async () => {
    const id = await createPage('on-air')
    expect(exported().some((file) => file.includes('on-air'))).toBe(false)

    const published = await transition('publish', id, publisher)
    expect(published.status, published.error).toBe(200)
    expect(asRecord(published.result).status).toBe(LIVE)
    expect(exported().some((file) => file.includes('on-air'))).toBe(true)

    const unpublished = await transition('unpublish', id, publisher)
    expect(unpublished.status, unpublished.error).toBe(200)
    expect(exported().some((file) => file.includes('on-air'))).toBe(false)
  })

  it("keeps the workflow's own bookkeeping out of the revision snapshot and the event", async () => {
    const id = await createPage('bookkeeping')
    heard.length = 0
    const published = await transition('publish', id, publisher)
    expect(published.status, published.error).toBe(200)
    expect(asRecord(published.result)).toHaveProperty('_workflow')

    const persistence = kestrel.contracts.find(PERSISTENCE)
    if (persistence === undefined) throw new Error('expected persistence@2')
    const entries = await persistence.findMany('revisions_entries', { documentId: id })
    if (!isOk(entries)) throw new Error('expected the revisions query to succeed')
    expect(entries.value.items.length).toBeGreaterThan(1)
    expect(JSON.stringify(entries.value.items)).not.toContain('_workflow')
    expect(heard.length).toBeGreaterThan(0)
    expect(JSON.stringify(heard)).not.toContain('_workflow')
  })

  it('answers the status of a document with the transitions it can take and the history of those it took', async () => {
    const id = await createPage('history')
    const before = await kestrel.run('pageWorkflow', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id/workflow' },
      headers: publisher,
      params: { id },
      query: { locale: 'de' },
    })
    expect(before.status, before.error).toBe(200)
    const options = boundaryCast<{ state: string; options: { transition: string; blocked: unknown }[] }>(
      before.result,
      'host',
    )
    expect(options.state).toBe('draft')
    expect(options.options.map((option) => option.transition)).toContain('publish')

    expect((await transition('publish', id, publisher)).status).toBe(200)
    const history = await kestrel.run('pageWorkflowHistory', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id/workflow/history' },
      headers: publisher,
      params: { id },
      query: { locale: 'de' },
    })
    const items = boundaryCast<{
      items: { transition: string; from: string; to: string; comment: string | null; actor: { name: string } }[]
      total: number
    }>(history.result, 'host')
    expect(items.total).toBe(1)
    expect(items.items[0]).toMatchObject({
      transition: 'publish',
      from: 'draft',
      to: LIVE,
      comment: null,
      actor: { name: 'publisher' },
    })
  })

  it('runs a planned transition when it is due, records the revision as the schedule and lists it in the history', async () => {
    const id = await createPage('planned')
    const at = Date.now() + 60_000
    const planned = await kestrel.run('scheduleTransitionPagePublish', {
      trigger: { kind: 'http', name: 'PUT /admin/pages/:id/transitions/publish/schedule' },
      headers: publisher,
      params: { id },
      query: { locale: 'de' },
      body: { at },
    })
    expect(planned.status, planned.error).toBe(200)

    const persistence = kestrel.contracts.find(PERSISTENCE)
    if (persistence === undefined) throw new Error('expected persistence@2')
    const moved = await persistence.updateMany('workflow_schedules', { documentId: id }, { at: Date.now() - 1000 })
    if (!isOk(moved)) throw new Error('expected moving the schedule to succeed')

    const emitted = await kestrel.run('emitDueTransitions', { trigger: { kind: 'cron', name: '* * * * *' } })
    expect(emitted.status, emitted.error).toBe(200)
    for (let attempt = 0; attempt < 40; attempt++) {
      const read = await kestrel.run('readAnyPage', {
        trigger: { kind: 'http', name: 'GET /admin/pages/:id' },
        headers: admin,
        params: { id },
        query: { locale: 'de' },
      })
      if (asRecord(read.result).status === LIVE) break
      await new Promise((done) => setTimeout(done, 100))
    }
    const read = await kestrel.run('readAnyPage', {
      trigger: { kind: 'http', name: 'GET /admin/pages/:id' },
      headers: admin,
      params: { id },
      query: { locale: 'de' },
    })
    expect(asRecord(read.result).status).toBe(LIVE)

    const entries = await persistence.findMany('revisions_entries', { documentId: id })
    if (!isOk(entries)) throw new Error('expected the revisions query to succeed')
    expect(JSON.stringify(entries.value.items)).toContain('schedule')
  })

  async function planTooLate(id: string, headers: Record<string, string>): Promise<number> {
    const planned = await kestrel.run('scheduleTransitionPagePublish', {
      trigger: { kind: 'http', name: 'PUT /admin/pages/:id/transitions/publish/schedule' },
      headers,
      params: { id },
      query: { locale: 'de' },
      body: { at: Date.now() + 60_000 },
    })
    expect(planned.status, planned.error).toBe(200)
    const persistence = kestrel.contracts.find(PERSISTENCE)
    if (persistence === undefined) throw new Error('expected persistence@2')
    const at = Date.now() - 2 * 86_400_000
    const moved = await persistence.updateMany('workflow_schedules', { documentId: id }, { at })
    if (!isOk(moved)) throw new Error('expected moving the schedule to succeed')
    return at
  }

  async function runCron(): Promise<Record<string, unknown>> {
    const ran = await kestrel.run('emitDueTransitions', { trigger: { kind: 'cron', name: '* * * * *' } })
    expect(ran.status, ran.error).toBe(200)
    return asRecord(ran.result)
  }

  async function messagesOf(
    headers: Record<string, string>,
  ): Promise<{ type: string; read: boolean; params: Record<string, unknown> }[]> {
    const listed = await kestrel.run('inboxMessages', { trigger: { kind: 'http', name: 'GET /admin/inbox' }, headers })
    expect(listed.status, listed.error).toBe(200)
    return boundaryCast<{ items: { type: string; read: boolean; params: Record<string, unknown> }[] }>(
      listed.result,
      'host',
    ).items
  }

  it('leaves one message with the entry and the reason for the person whose planned step was not run, and none for anybody else', async () => {
    const id = await createPage('missed')
    const plannedAt = await planTooLate(id, publisher)
    expect((await runCron()).missed).toEqual({ emitted: 1, failed: [] })
    expect((await runCron()).missed).toEqual({ emitted: 0, failed: [] })

    expect((await messagesOf(publisher)).map(({ type, read, params }) => ({ type, read, params }))).toEqual([
      {
        type: 'workflow.missed',
        read: false,
        params: {
          collection: 'pages',
          id,
          locale: 'de',
          transition: 'publish',
          plannedAt,
          'blocked.code': 'late',
          'blocked.details.latenessSeconds': 86_400,
        },
      },
    ])
    expect((await messagesOf(admin)).filter((message) => message.type === 'workflow.missed')).toEqual([])
    expect((await messagesOf(editor)).filter((message) => message.type === 'workflow.missed')).toEqual([])
  })

  it('leaves no message for a person who may no longer open the entry, and lists nothing as failed', async () => {
    const id = await createPage('missed-without-right')
    const planner = await createUser('planner', ['publisher'])
    await planTooLate(id, planner)
    const me = await kestrel.run('me', { trigger: { kind: 'http', name: 'GET /me' }, headers: planner })
    const changed = await kestrel.run('updateUser', {
      trigger: { kind: 'http', name: 'PATCH /users/:id' },
      headers: admin,
      params: { id: String(asRecord(me.result).id) },
      body: { roles: ['reader'] },
    })
    expect(changed.status, changed.error).toBe(200)

    expect((await runCron()).missed).toEqual({ emitted: 1, failed: [] })
    const signedIn = await login('planner', 'correct horse battery staple')
    expect((await messagesOf(signedIn)).map((message) => message.type)).not.toContain('workflow.missed')
  })
})
