import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { boot, defineConfig, type Kestrel, type ModuleDefinition } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { ok } from '@michaelthielemann/kestrel/result'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import type { Renderer } from '@michaelthielemann/kestrel-contracts/renderer2'
import { expectOk } from '@michaelthielemann/kestrel-contracts/testing/result'
import rendererNuxt from '@michaelthielemann/kestrel-renderer-nuxt'
import insights from '@michaelthielemann/kestrel-insights'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature } from '#kestrel/pipelines'
import { layerBootInput } from './utils/boot-input'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'
const NO_POLLING_MS = 3_600_000

interface Render {
  path: string
  outcome: string
}

interface QueueRow {
  id: string
  name: string
  payload: Record<string, unknown>
  pipeline: string
}

function resolvingRenderer(kestrel: () => Kestrel, renders: Render[]): ModuleDefinition {
  const renderer: Renderer = {
    formats: () => ['html'],
    render: async ({ path, document }) => {
      const { result } = await kestrel().run('resolvePage', {
        trigger: { kind: 'http', name: 'GET /site/*path' },
        params: { path },
      })
      const target = boundaryCast<{ redirect?: { to: string } } | undefined>(result, 'host')?.redirect?.to
      renders.push({ path, outcome: target ?? String(document.title) })
      if (target !== undefined) return ok({ kind: 'withheld', reason: 'redirected', target })
      return ok({
        kind: 'rendered',
        data: `<html><body><h1>${String(document.title)}</h1></body></html>`,
        contentType: 'text/html',
        extension: 'html',
      })
    },
  }
  return { ...rendererNuxt, setup: () => Promise.resolve(renderer) }
}

describe('redirects.json after moved pages, with the events queue', () => {
  let appRoot: string

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-redirect-bundle-')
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

  async function site(change: { add?: readonly Feature[]; drop?: readonly Feature[] } = {}) {
    const { contentModel, contentTypes, features } = await import('../../../playground/shared/model')
    const { default: collectionsUi } = await import('../../../playground/shared/collections-ui')
    const { default: fieldTypes } = await import('../../../playground/shared/field-types')
    const activeFeatures = [
      ...(features as readonly Feature[]).filter((feature) => change.drop?.includes(feature) !== true),
      'eventsQueue',
      ...(change.add ?? []),
    ] satisfies Feature[]
    const modules = presetModuleConfig({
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
      eventsQueue: { pollMs: NO_POLLING_MS },
      roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'media.read', 'settings.read'] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    const preset = definePreset({
      modules,
      features: activeFeatures,
      collections: contentTypes,
      collectionsUi,
      fieldTypes,
    })
    const renders: Render[] = []
    const booted: { kestrel?: Kestrel } = {}
    const kestrel = await boot({
      ...layerBootInput({
        config: { ...defineConfig({ modules, triggers: preset.triggers, http: null }), http: null },
        modules: presetModules(modules, {
          '@michaelthielemann/kestrel-insights': insights,
          '@michaelthielemann/kestrel-renderer-nuxt': resolvingRenderer(() => booted.kestrel!, renders),
        }),
        pipelines: preset.pipelines,
        bundledSchemas: { mode: 'none', schemas: {} },
      }),
      logger: silentLogger,
    })
    booted.kestrel = kestrel
    await kestrel.start()
    const queue = kestrel.contracts.find(PERSISTENCE)!

    type Input = Omit<Parameters<Kestrel['run']>[1], 'trigger' | 'headers'>
    async function run(
      pipeline: string,
      input: Input = {},
      headers: Record<string, string> = {},
    ): Promise<Record<string, unknown>> {
      const done = await kestrel.run(pipeline, { trigger: { kind: 'http', name: pipeline }, headers, ...input })
      if (done.status !== 200) throw new Error(`${pipeline} answered ${done.status}: ${done.error ?? ''}`)
      return boundaryCast<Record<string, unknown>>(done.result, 'host')
    }
    const { token } = await run('login', { body: { username: 'admin', password: 'change-me' } })
    const headers = { authorization: `Bearer ${String(token)}` }

    async function deliver(chosen: (pipeline: string) => boolean = () => true): Promise<void> {
      for (;;) {
        const waiting = expectOk(
          await queue.findMany('events_queue', { state: 'pending' }, { sort: { createdAt: 'asc' } }),
        ).items
        const rows = boundaryCast<QueueRow[]>(waiting, 'host').filter((row) => chosen(row.pipeline))
        if (rows.length === 0) return
        for (const row of rows) {
          expectOk(
            await queue.updateOne('events_queue', row.id, { state: 'done', coalesceKey: null, finishedAt: Date.now() }),
          )
          const done = await kestrel.run(row.pipeline, {
            trigger: { kind: 'event', name: row.name },
            payload: row.payload,
          })
          if (done.status !== 200) throw new Error(`${row.pipeline} answered ${done.status}: ${done.error ?? ''}`)
        }
      }
    }

    const file = (name: string): string => {
      const at = join(appRoot, 'blobs', 'site', name)
      return existsSync(at) ? readFileSync(at, 'utf8') : ''
    }
    return {
      kestrel,
      renders,
      deliver,
      file,
      run: (pipeline: string, input?: Input) => run(pipeline, input, headers),
      refreshes: async () =>
        boundaryCast<QueueRow[]>(
          expectOk(await queue.findMany('events_queue', { pipeline: 'refreshRedirects' })).items,
          'host',
        ).map((row) => row.name),
      publish: (slug: string, title: string) =>
        run(
          'createPage',
          { body: { locale: 'de', slug, title, status: 'published', body: [], accent: '#123456' } },
          headers,
        ),
    }
  }

  it('writes one list with every address an import moved, of overwritten pages and of a page it creates', async () => {
    const { kestrel, deliver, file, run, publish, refreshes } = await site({ add: ['transfer'], drop: ['trash'] })
    const finish = async (pipeline: string, id: unknown, phase: string): Promise<Record<string, unknown>> => {
      for (let round = 0; round < 50; round += 1) {
        const job = await run(pipeline, { params: { id: String(id) } })
        if (job.phase === phase) return job
        if (job.phase === 'failed') throw new Error(`the job failed: ${JSON.stringify(job.failure)}`)
        await run('advanceTransfers')
        await deliver((name) => name !== 'refreshRedirects')
      }
      throw new Error(`the job never reached ${phase}`)
    }
    const move = (page: Record<string, unknown>, slug: string) =>
      run('updatePage', {
        params: { id: String(page.id) },
        query: { locale: 'de', expectedUpdatedAt: String(page.updatedAt) },
        body: { slug },
      })
    const list = (): string[] =>
      boundaryCast<{ from: string; target: string }[]>(JSON.parse(file('redirects.json')), 'host')
        .map(({ from, target }) => `${from} -> ${target}`)
        .sort()
    try {
      const courses = await publish('kurse', 'Kurse')
      const dates = await publish('termine', 'Termine')
      const rooms = await publish('raeume', 'Räume')
      await deliver()
      const { id: exportId } = await run('startTransferExport', { body: { content: ['pages'] } })
      await finish('readTransferExport', exportId, 'finished')
      const part = boundaryCast<{ data: Uint8Array }>(
        await run('downloadTransferExport', {
          params: { id: String(exportId) },
          payload: { part: 0 },
          query: { part: '0' },
        }),
        'host',
      )
      const archive = Buffer.from(part.data)

      await move(courses, 'kurse-archiv')
      await move(dates, 'termine-archiv')
      await run('deletePage', { params: { id: String(rooms.id) } })
      await move(await publish('raeume', 'Halle'), 'halle')
      await deliver()
      expect(list()).toEqual(['/kurse -> /kurse-archiv', '/raeume -> /halle', '/termine -> /termine-archiv'])
      const before = await refreshes()

      const { id } = await run('createTransferUpload', {
        body: { size: archive.length, sha256: createHash('sha256').update(archive).digest('hex') },
      })
      await run('uploadTransferPart', {
        params: { id: String(id) },
        payload: { part: '0' },
        body: { part: '0' },
        files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: archive }],
      })
      await run('stageTransfer', { params: { id: String(id) } })
      await finish('readTransferJob', id, 'staged')
      await run('checkTransferJob', { params: { id: String(id) }, body: { mode: 'migration' } })
      await finish('readTransferJob', id, 'checked')
      await run('confirmTransferJob', { params: { id: String(id) }, body: { conflictMode: 'overwrite' } })
      await finish('readTransferJob', id, 'finished')
      await deliver((pipeline) => pipeline !== 'refreshRedirects')
      expect((await refreshes()).slice(before.length).sort()).toEqual(['delivery.pathsChanged', 'redirects.stale'])

      await deliver()
      expect(list()).toEqual(['/kurse-archiv -> /kurse', '/termine-archiv -> /termine'])
      expect(file('raeume/index.html')).toContain('<h1>Räume</h1>')
    } finally {
      await kestrel.stop()
    }
  }, 60_000)

  it('shows the page that took over the address on the public site when a redirect comes and goes before the list is written', async () => {
    const { kestrel, renders, deliver, file, run, publish } = await site()
    try {
      const first = await publish('termine', 'Termine')
      await deliver()
      expect(file('termine/index.html')).toContain('<h1>Termine</h1>')
      await run('refreshRedirects')
      expect(await run('refreshRedirects')).toMatchObject({ skipped: 'current' })

      await run('updatePage', {
        params: { id: String(first.id) },
        query: { locale: 'de', expectedUpdatedAt: String(first.updatedAt) },
        body: { slug: 'termine-archiv' },
      })
      await deliver((pipeline) => pipeline === 'pathsMovedRedirects')
      await publish('termine', 'Neue Termine')
      await deliver((pipeline) => pipeline !== 'pathsMovedRedirects' && pipeline !== 'refreshRedirects')
      expect(renders.filter(({ path }) => path === '/termine').at(-1)).toEqual({
        path: '/termine',
        outcome: '/termine-archiv',
      })

      await deliver((pipeline) => pipeline !== 'refreshRedirects')
      await deliver()
      expect(file('termine/index.html')).toContain('<h1>Neue Termine</h1>')
      expect(file('termine-archiv/index.html')).toContain('<h1>Termine</h1>')
      expect(JSON.parse(file('redirects.json'))).toEqual([])
    } finally {
      await kestrel.stop()
    }
  })
})
