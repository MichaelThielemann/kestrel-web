import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { boot, defineConfig, isOk, type ModuleDefinition } from '@michaelthielemann/kestrel'
import { stepFactory, type Context } from '@michaelthielemann/kestrel/context'
import { ok } from '@michaelthielemann/kestrel/result'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import deliveryStatic from '@michaelthielemann/kestrel-delivery-static'
import rendererNuxt from '@michaelthielemann/kestrel-renderer-nuxt'
import insights from '@michaelthielemann/kestrel-insights'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature } from '#kestrel/pipelines'
import { readinessFromHealth } from './utils/readiness'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { servedInput } from './__fixtures__/served-input'

interface RelayPipelineReport {
  event: string
  pipeline: string
  status: string
  attempts: number
  dead: boolean
  error: string | null
}

interface RelayReport {
  status: string
  pipelines: RelayPipelineReport[]
}

function relayOf(result: unknown): RelayReport {
  const record = boundaryCast<{ _events?: RelayReport }>(result, 'host')
  if (record._events === undefined) throw new Error('expected the response to carry _events')
  return record._events
}

function deliveryStaticWithAlwaysFailingPublish(): ModuleDefinition {
  return {
    ...deliveryStatic,
    steps: (instance: unknown) => {
      const real = deliveryStatic.steps!(instance)
      return {
        ...real,
        publish: stepFactory(
          (_type: string) => (ctx: Context) =>
            Promise.resolve(ctx.fail('TRANSIENT', 'forced failure for the delivery relay acceptance test')),
        ),
      }
    },
  }
}

const rendererNuxtAlwaysSucceeding: ModuleDefinition = {
  ...rendererNuxt,
  setup: () =>
    Promise.resolve({
      formats: () => ['html'],
      render: () =>
        Promise.resolve(ok({ data: '<html><body>ok</body></html>', contentType: 'text/html', extension: 'html' })),
    }),
}

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

describe('delivery is an event pipeline, delivered by events.relay', () => {
  let appRoot: string

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-delivery-relay-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(() => {
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  async function bootWithFailingPublish(withQueue: boolean) {
    const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
    const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
    const { default: fieldTypes } = await import('../../../playground/shared/field-types')
    const activeFeatures = (withQueue ? [...features, 'eventsQueue'] : features) as readonly Feature[]

    const moduleConfig = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: contentModel,
      features: activeFeatures,
      replication: { siteId: 'test-site' },
      collectionsUi,
      fieldTypes,
      audit: { retentionDays: 365 },
      roles: { roles: { admin: ['*'], editor: ['pages.*'] }, anonymous: ['media.read'] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    const preset = definePreset({
      modules: moduleConfig,
      features: activeFeatures,
      collections: contentTypes,
      collectionsUi,
      fieldTypes,
    })
    const config = defineConfig({ modules: moduleConfig, triggers: preset.triggers, http: null })
    const bootedModules = presetModules(config.modules, {
      '@michaelthielemann/kestrel-insights': insights,
      '@michaelthielemann/kestrel-delivery-static': deliveryStaticWithAlwaysFailingPublish(),
      '@michaelthielemann/kestrel-renderer-nuxt': rendererNuxtAlwaysSucceeding,
    })
    const kestrel = await boot(
      servedInput({ config: { ...config, http: null }, modules: bootedModules, pipelines: preset.pipelines }),
    )
    await kestrel.start()

    const login = await kestrel.run('login', {
      trigger: { kind: 'http', name: 'POST /login' },
      body: { username: 'admin', password: 'change-me' },
    })
    if (
      login.status !== 200 ||
      login.result === undefined ||
      typeof login.result !== 'object' ||
      !('token' in login.result)
    ) {
      throw new Error('expected the login run to produce a token')
    }
    const token = String(login.result.token)
    return { kestrel, token }
  }

  async function createDraftPage(
    kestrel: Awaited<ReturnType<typeof bootWithFailingPublish>>['kestrel'],
    token: string,
    slug: string,
  ) {
    return kestrel.run('createPage', {
      trigger: { kind: 'http', name: 'POST /pages' },
      headers: { authorization: `Bearer ${token}` },
      body: { locale: 'de', slug, title: 'Relay acceptance', status: 'draft', body: [], accent: '#123456' },
    })
  }

  it('queue: a forced delivery.publish failure answers 200 with _events.status "error" naming publishPage, and stores the page and its revision (the reference index runs but stays empty, since this page has no reference fields)', async () => {
    const { kestrel, token } = await bootWithFailingPublish(true)
    try {
      const create = await createDraftPage(kestrel, token, 'relay-queue-create')
      expect(create.status).toBe(200)
      const relay = relayOf(create.result)
      expect(relay.status).toBe('error')
      expect(relay.pipelines).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ event: 'page.created', pipeline: 'publishPage', status: 'error' }),
          expect.objectContaining({ event: 'page.created', pipeline: 'pageDependents', status: 'queued' }),
        ]),
      )
      expect(relay.pipelines).toHaveLength(2)

      const persistence = kestrel.contracts.find(PERSISTENCE)
      if (persistence === undefined) throw new Error('expected the booted instance to provide persistence@2')

      const pages = await persistence.findMany('pages', {}, { withTotal: true })
      if (!isOk(pages)) throw new Error('expected the pages query to succeed')
      expect(pages.value.total).toBe(1)

      const revisions = await persistence.findMany('revisions_heads', { collection: 'pages' }, { withTotal: true })
      if (!isOk(revisions)) throw new Error('expected the revisions_heads query to succeed')
      expect(revisions.value.total).toBe(1)

      const referencesIndex = await persistence.findMany('references_index', { fromType: 'pages' }, { withTotal: true })
      if (!isOk(referencesIndex)) throw new Error('expected the references_index query to succeed')
      expect(referencesIndex.value.total).toBe(0)

      const queueRow = await persistence.findMany(
        'events_queue',
        { name: 'page.created', pipeline: 'publishPage' },
        { withTotal: true },
      )
      if (!isOk(queueRow)) throw new Error('expected the events_queue query to succeed')
      expect(queueRow.value.total).toBe(1)
      expect(queueRow.value.items[0]).toMatchObject({ state: 'pending', attempts: 1 })
    } finally {
      await kestrel.stop()
    }
  })

  it("retrying the dead-lettered delivery does not re-run the revision or the reference index (the row is marked dead directly here; the attempts/backoff timing that gets a row there is the backend's own concern, not this pipeline's)", async () => {
    const { kestrel, token } = await bootWithFailingPublish(true)
    try {
      const create = await createDraftPage(kestrel, token, 'relay-queue-retry')
      expect(create.status).toBe(200)

      const persistence = kestrel.contracts.find(PERSISTENCE)
      if (persistence === undefined) throw new Error('expected the booted instance to provide persistence@2')

      const rows = await persistence.findMany('events_queue', { name: 'page.created', pipeline: 'publishPage' })
      if (!isOk(rows)) throw new Error('expected the events_queue query to succeed')
      const row = rows.value.items[0]
      if (row === undefined) throw new Error('expected one queued delivery row')

      const marked = await persistence.updateMany(
        'events_queue',
        { id: row.id },
        { state: 'dead', attempts: 5, availableAt: Date.now() },
      )
      if (!isOk(marked)) throw new Error('expected marking the row dead to succeed')

      const dead = await kestrel.run('eventsDead', {
        trigger: { kind: 'http', name: 'GET /admin/events/dead' },
        headers: { authorization: `Bearer ${token}` },
        query: { limit: 10 },
      })
      expect(dead.status).toBe(200)
      const deadItems = boundaryCast<{ items: { id: string; pipeline: string; runId: string }[] }>(
        dead.result,
        'host',
      ).items
      expect(deadItems).toContainEqual(expect.objectContaining({ id: row.id, pipeline: 'publishPage' }))
      expect(deadItems.find((item) => item.id === row.id)?.runId).not.toBe('')

      const revisionsBefore = await persistence.findMany(
        'revisions_heads',
        { collection: 'pages' },
        { withTotal: true },
      )
      if (!isOk(revisionsBefore)) throw new Error('expected the revisions_heads query to succeed')
      const referencesBefore = await persistence.findMany(
        'references_index',
        { fromType: 'pages' },
        { withTotal: true },
      )
      if (!isOk(referencesBefore)) throw new Error('expected the references_index query to succeed')

      const retried = await kestrel.run('eventsRetryOne', {
        trigger: { kind: 'http', name: 'POST /admin/events/dead/:id/retry' },
        headers: { authorization: `Bearer ${token}` },
        params: { id: row.id },
      })
      expect(retried.status).toBe(200)

      const revisionsAfter = await persistence.findMany('revisions_heads', { collection: 'pages' }, { withTotal: true })
      if (!isOk(revisionsAfter)) throw new Error('expected the revisions_heads query to succeed')
      const referencesAfter = await persistence.findMany('references_index', { fromType: 'pages' }, { withTotal: true })
      if (!isOk(referencesAfter)) throw new Error('expected the references_index query to succeed')

      expect(revisionsAfter.value.total).toBe(revisionsBefore.value.total)
      expect(referencesAfter.value.total).toBe(referencesBefore.value.total)
    } finally {
      await kestrel.stop()
    }
  })

  it('direct: the same forced failure answers 200 with _events.status "error", dead: true, nothing to retry', async () => {
    const { kestrel, token } = await bootWithFailingPublish(false)
    try {
      const create = await createDraftPage(kestrel, token, 'relay-direct-create')
      expect(create.status).toBe(200)
      const relay = relayOf(create.result)
      expect(relay.status).toBe('error')
      expect(relay.pipelines).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ event: 'page.created', pipeline: 'publishPage', status: 'error', dead: true }),
          expect.objectContaining({ event: 'page.created', pipeline: 'pageDependents', status: 'done' }),
        ]),
      )
      expect(relay.pipelines).toHaveLength(2)
    } finally {
      await kestrel.stop()
    }
  })

  it('a dead-lettered event is counted and the instance stays ready', async () => {
    const { kestrel, token } = await bootWithFailingPublish(true)
    try {
      const create = await createDraftPage(kestrel, token, 'relay-queue-status')
      expect(create.status).toBe(200)

      const persistence = kestrel.contracts.find(PERSISTENCE)
      if (persistence === undefined) throw new Error('expected the booted instance to provide persistence@2')
      const rows = await persistence.findMany('events_queue', { name: 'page.created', pipeline: 'publishPage' })
      if (!isOk(rows)) throw new Error('expected the events_queue query to succeed')
      const row = rows.value.items[0]
      if (row === undefined) throw new Error('expected one queued delivery row')
      const marked = await persistence.updateMany(
        'events_queue',
        { id: row.id },
        { state: 'dead', attempts: 5, availableAt: Date.now() },
      )
      if (!isOk(marked)) throw new Error('expected marking the row dead to succeed')

      const status = await kestrel.run('eventsDeliveryStatus', {
        trigger: { kind: 'http', name: 'GET /admin/events/delivery' },
        headers: { authorization: `Bearer ${token}` },
      })
      expect(status.status).toBe(200)
      expect(boundaryCast<{ dead: number; scope: string }>(status.result, 'host')).toMatchObject({
        dead: 1,
        scope: 'store',
      })
      expect(readinessFromHealth(kestrel)).toEqual({ ready: true })
    } finally {
      await kestrel.stop()
    }
  })

  it('a failed inline delivery is counted and the instance stays ready', async () => {
    const { kestrel, token } = await bootWithFailingPublish(false)
    try {
      const create = await createDraftPage(kestrel, token, 'relay-direct-status')
      expect(create.status).toBe(200)

      const status = await kestrel.run('eventsDeliveryStatus', {
        trigger: { kind: 'http', name: 'GET /admin/events/delivery' },
        headers: { authorization: `Bearer ${token}` },
      })
      expect(status.status).toBe(200)
      expect(boundaryCast<{ dead: number; scope: string }>(status.result, 'host')).toMatchObject({
        dead: 1,
        scope: 'process',
      })
      expect(readinessFromHealth(kestrel)).toEqual({ ready: true })
    } finally {
      await kestrel.stop()
    }
  })

  it('an anonymous request for the delivery status is refused', async () => {
    const { kestrel } = await bootWithFailingPublish(false)
    try {
      const status = await kestrel.run('eventsDeliveryStatus', {
        trigger: { kind: 'http', name: 'GET /admin/events/delivery' },
      })
      expect(status.status).toBe(401)
    } finally {
      await kestrel.stop()
    }
  })

  it('an editor request for the delivery status is refused', async () => {
    const { kestrel, token } = await bootWithFailingPublish(false)
    try {
      const createEditor = await kestrel.run('createUser', {
        trigger: { kind: 'http', name: 'POST /users' },
        headers: { authorization: `Bearer ${token}` },
        body: { username: 'editor-only', password: 'change-me-too', roles: ['editor'] },
      })
      expect(createEditor.status).toBe(200)

      const editorLogin = await kestrel.run('login', {
        trigger: { kind: 'http', name: 'POST /login' },
        body: { username: 'editor-only', password: 'change-me-too' },
      })
      expect(editorLogin.status).toBe(200)
      if (
        editorLogin.result === undefined ||
        typeof editorLogin.result !== 'object' ||
        !('token' in editorLogin.result)
      ) {
        throw new Error('expected the editor login run to produce a token')
      }
      const editorToken = String(editorLogin.result.token)

      const status = await kestrel.run('eventsDeliveryStatus', {
        trigger: { kind: 'http', name: 'GET /admin/events/delivery' },
        headers: { authorization: `Bearer ${editorToken}` },
      })
      expect(status.status).toBe(403)
    } finally {
      await kestrel.stop()
    }
  })
})

describe('a delete is not served after the response, with a working relay', () => {
  let appRoot: string

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-delivery-relay-delete-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(() => {
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('removes the published output before DELETE answers, in the queue mode', async () => {
    const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
    const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
    const { default: fieldTypes } = await import('../../../playground/shared/field-types')
    const activeFeatures = [...features, 'eventsQueue'] as readonly Feature[]

    const moduleConfig = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: contentModel,
      features: activeFeatures,
      replication: { siteId: 'test-site' },
      collectionsUi,
      fieldTypes,
      audit: { retentionDays: 365 },
      roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    const preset = definePreset({
      modules: moduleConfig,
      features: activeFeatures,
      collections: contentTypes,
      collectionsUi,
      fieldTypes,
    })
    const config = defineConfig({ modules: moduleConfig, triggers: preset.triggers, http: null })
    const bootedModules = presetModules(config.modules, {
      '@michaelthielemann/kestrel-insights': insights,
      '@michaelthielemann/kestrel-renderer-nuxt': rendererNuxtAlwaysSucceeding,
    })
    const kestrel = await boot(
      servedInput({ config: { ...config, http: null }, modules: bootedModules, pipelines: preset.pipelines }),
    )

    try {
      await kestrel.start()

      const login = await kestrel.run('login', {
        trigger: { kind: 'http', name: 'POST /login' },
        body: { username: 'admin', password: 'change-me' },
      })
      if (
        login.status !== 200 ||
        login.result === undefined ||
        typeof login.result !== 'object' ||
        !('token' in login.result)
      ) {
        throw new Error('expected the login run to produce a token')
      }
      const token = String(login.result.token)

      const create = await kestrel.run('createPage', {
        trigger: { kind: 'http', name: 'POST /pages' },
        headers: { authorization: `Bearer ${token}` },
        body: {
          locale: 'de',
          slug: 'relay-delete-published',
          title: 'Relay delete acceptance',
          status: 'published',
          body: [],
          accent: '#123456',
        },
      })
      expect(create.status).toBe(200)
      const created = boundaryCast<{ id: string }>(create.result, 'host')
      expect(relayOf(create.result).pipelines).toContainEqual(
        expect.objectContaining({ pipeline: 'publishPage', status: 'done' }),
      )

      const statusBefore = await kestrel.run('pagePublishStatus', {
        trigger: { kind: 'http', name: 'GET /admin/publish-status/pages/:id' },
        headers: { authorization: `Bearer ${token}` },
        params: { id: created.id },
      })
      expect(statusBefore.status).toBe(200)
      expect(boundaryCast<{ state: string }[]>(statusBefore.result, 'host')).toContainEqual(
        expect.objectContaining({ state: 'live' }),
      )

      const del = await kestrel.run('deletePage', {
        trigger: { kind: 'http', name: 'DELETE /pages/:id' },
        headers: { authorization: `Bearer ${token}` },
        params: { id: created.id },
      })
      expect(del.status).toBe(200)
      expect(relayOf(del.result).pipelines).toContainEqual(
        expect.objectContaining({ pipeline: 'unpublishPage', status: 'done' }),
      )

      const statusAfter = await kestrel.run('pagePublishStatus', {
        trigger: { kind: 'http', name: 'GET /admin/publish-status/pages/:id' },
        headers: { authorization: `Bearer ${token}` },
        params: { id: created.id },
      })
      expect(statusAfter.status).toBe(200)
      expect(boundaryCast<unknown[]>(statusAfter.result, 'host')).toEqual([])
    } finally {
      await kestrel.stop()
    }
  })
})

describe('publishInLane answers a save before the page is rendered', () => {
  let appRoot: string

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-delivery-relay-lane-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(() => {
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  const gate: { open: () => void; closed: Promise<void> } = { open: () => {}, closed: Promise.resolve() }
  const closeGate = (): void => {
    gate.closed = new Promise<void>((resolveGate) => {
      gate.open = resolveGate
    })
  }
  const gatedRenderer: ModuleDefinition = {
    ...rendererNuxt,
    setup: () =>
      Promise.resolve({
        formats: () => ['html'],
        render: async () => {
          await gate.closed
          return ok({ data: '<html><body>ok</body></html>', contentType: 'text/html', extension: 'html' })
        },
      }),
  }
  const until = async (done: () => Promise<boolean>): Promise<void> => {
    for (let waited = 0; waited < 5000; waited += 20) {
      if (await done()) return
      await new Promise((settle) => setTimeout(settle, 20))
    }
    throw new Error('the lane did not finish')
  }

  async function bootWithLane() {
    closeGate()
    const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
    const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
    const { default: fieldTypes } = await import('../../../playground/shared/field-types')
    const activeFeatures = [...features, 'eventsQueue'] as readonly Feature[]
    const moduleConfig = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: contentModel,
      features: activeFeatures,
      replication: { siteId: 'test-site' },
      collectionsUi,
      fieldTypes,
      eventsQueue: { publishInLane: true, pollMs: 20 },
      audit: { retentionDays: 365 },
      roles: { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    const preset = definePreset({
      modules: moduleConfig,
      features: activeFeatures,
      collections: contentTypes,
      collectionsUi,
      fieldTypes,
    })
    const config = defineConfig({ modules: moduleConfig, triggers: preset.triggers, http: null })
    const bootedModules = presetModules(config.modules, {
      '@michaelthielemann/kestrel-insights': insights,
      '@michaelthielemann/kestrel-renderer-nuxt': gatedRenderer,
    })
    const kestrel = await boot(
      servedInput({ config: { ...config, http: null }, modules: bootedModules, pipelines: preset.pipelines }),
    )
    await kestrel.start()
    const login = await kestrel.run('login', {
      trigger: { kind: 'http', name: 'POST /login' },
      body: { username: 'admin', password: 'change-me' },
    })
    const token = String(boundaryCast<{ token: string }>(login.result, 'host').token)
    const headers = { authorization: `Bearer ${token}` }
    const create = (slug: string) =>
      kestrel.run('createPage', {
        trigger: { kind: 'http', name: 'POST /pages' },
        headers,
        body: { locale: 'de', slug, title: 'Lane acceptance', status: 'published', body: [], accent: '#123456' },
      })
    const states = async (id: string): Promise<string[]> => {
      const status = await kestrel.run('pagePublishStatus', {
        trigger: { kind: 'http', name: 'GET /admin/publish-status/pages/:id' },
        headers,
        params: { id },
      })
      return boundaryCast<Array<{ state: string }>>(status.result, 'host').map((row) => row.state)
    }
    const remove = (id: string) =>
      kestrel.run('deletePage', { trigger: { kind: 'http', name: 'DELETE /pages/:id' }, headers, params: { id } })
    const queueIdle = async (): Promise<boolean> => {
      const status = await kestrel.run('eventsQueueStatus', {
        trigger: { kind: 'http', name: 'GET /admin/events/status' },
        headers,
      })
      const counts = boundaryCast<{ pending: number; running: number }>(status.result, 'host')
      return counts.pending === 0 && counts.running === 0
    }
    return { kestrel, create, states, remove, queueIdle }
  }

  const outputOf = (slug: string): string => resolve(appRoot, 'blobs', 'site', slug, 'index.html')

  it('answers with _events pending and publishPage queued, and the output is live after the lane has run', async () => {
    const { kestrel, create, states } = await bootWithLane()
    try {
      const created = await create('lane-save')
      expect(created.status).toBe(200)
      const relay = relayOf(created.result)
      expect(relay.status).toBe('pending')
      expect(relay.pipelines).toContainEqual(expect.objectContaining({ pipeline: 'publishPage', status: 'queued' }))
      const id = boundaryCast<{ id: string }>(created.result, 'host').id
      expect(await states(id)).not.toContain('live')
      expect(existsSync(outputOf('lane-save'))).toBe(false)
      gate.open()
      await until(async () => (await states(id)).includes('live'))
      expect(await states(id)).toContain('live')
      expect(existsSync(outputOf('lane-save'))).toBe(true)
    } finally {
      await kestrel.stop()
    }
  })

  it('removes the output before DELETE answers, and a page saved and deleted at once leaves no output behind', async () => {
    const { kestrel, create, states, remove, queueIdle } = await bootWithLane()
    try {
      const first = await create('lane-delete')
      const firstId = boundaryCast<{ id: string }>(first.result, 'host').id
      gate.open()
      await until(async () => (await states(firstId)).includes('live'))
      await until(queueIdle)
      expect(existsSync(outputOf('lane-delete'))).toBe(true)
      const deleted = await remove(firstId)
      expect(deleted.status).toBe(200)
      expect(relayOf(deleted.result).pipelines).toContainEqual(
        expect.objectContaining({ pipeline: 'unpublishPage', status: 'done' }),
      )
      expect(await states(firstId)).toEqual([])
      expect(existsSync(outputOf('lane-delete'))).toBe(false)

      closeGate()
      const second = await create('lane-gone')
      const secondId = boundaryCast<{ id: string }>(second.result, 'host').id
      expect((await remove(secondId)).status).toBe(200)
      gate.open()
      await new Promise((settle) => setTimeout(settle, 300))
      expect(await states(secondId)).toEqual([])
      expect(existsSync(outputOf('lane-gone'))).toBe(false)
    } finally {
      await kestrel.stop()
    }
  })
})
