import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { defineModule } from '@michaelthielemann/kestrel'
import type { Context } from '@michaelthielemann/kestrel/context'
import { definePipeline } from '@michaelthielemann/kestrel/definePipeline'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { Feature } from '#kestrel/pipelines'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'

interface Failure {
  id: string
  code: string
  details?: Record<string, unknown>
  written?: boolean
}

interface Job {
  id: string
  action: string
  state: string
  total: number
  done: number
  failed: number
  failures: { items: Failure[] }
}

interface Page {
  id: string
  updatedAt: number
  title: unknown
  status: unknown
  parent?: unknown
}

interface TrashEntry {
  id: string
  kind: string
  documentId: string
}

type Headers = Record<string, string>
type Selection =
  { kind: 'entries'; entries: readonly { id: string; updatedAt?: number }[] } | { kind: 'job'; job: string }

const ROLES = { roles: { admin: ['*'], reader: ['pages.read'] }, anonymous: ['media.read'] }
const DELIVERIES: [string, Feature[]][] = [
  ['the event queue', ['eventsQueue']],
  ['direct events', []],
]

describe('the bulk feature and the trash of a collection', () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let requests = 0

  const booted = async (options: BootOptions = {}): Promise<{ instance: BootedPreset; headers: Headers }> => {
    preset = await bootPlaygroundPreset(appRoot, ROLES, options)
    return { instance: preset, headers: await preset.login('admin', ADMIN_PASSWORD) }
  }

  const answered = async <T>(run: ReturnType<BootedPreset['call']>): Promise<T> => {
    const { status, error, result } = await run
    expect(status, error).toBe(200)
    return boundaryCast<T>(result, 'host')
  }

  const read = ({ call }: BootedPreset, headers: Headers, id: string, locale: string) =>
    call('readAnyPage', 'GET /admin/pages/:id', { headers, params: { id }, query: { locale } })

  const add = async (
    instance: BootedPreset,
    headers: Headers,
    slug: string,
    extra: Record<string, unknown> = {},
  ): Promise<Page> => {
    const { id } = await answered<Page>(
      instance.call('createPage', 'POST /pages', {
        headers,
        body: { locale: 'de', title: `Seite ${slug}`, slug, status: 'draft', ...extra },
      }),
    )
    const { updatedAt } = await answered<Page>(read(instance, headers, id, 'de'))
    return answered<Page>(
      instance.call('updatePage', 'PATCH /pages/:id', {
        headers,
        params: { id },
        query: { locale: 'en', expectedUpdatedAt: String(updatedAt) },
        body: { locale: 'en', title: `Page ${slug}`, slug: `${slug}-en`, status: 'draft' },
      }),
    )
  }

  const start = (
    { call }: BootedPreset,
    headers: Headers,
    action: 'delete' | 'restore',
    selection: Selection,
    query?: Record<string, string>,
  ) => {
    requests += 1
    return call(
      action === 'delete' ? 'startBulkPageDelete' : 'startBulkPageRestore',
      `POST /admin/pages/bulk/${action}`,
      { headers, body: { requestKey: `request-${requests}`, selection, ...(query === undefined ? {} : { query }) } },
    )
  }

  const ended = async ({ call }: BootedPreset, headers: Headers, id: string, state = 'finished'): Promise<Job> => {
    let job: Job | undefined
    await vi.waitFor(
      async () => {
        job = await answered<Job>(call('readBulkJob', 'GET /admin/bulk-jobs/:id', { headers, params: { id } }))
        expect(job.state).toBe(state)
      },
      { timeout: 30_000, interval: 25 },
    )
    if (job === undefined) throw new Error('expected a job')
    return job
  }

  const run = async (
    instance: BootedPreset,
    headers: Headers,
    action: 'delete' | 'restore',
    selection: Selection,
    query?: Record<string, string>,
  ): Promise<Job> =>
    ended(instance, headers, (await answered<Job>(start(instance, headers, action, selection, query))).id)

  const versions = (pages: readonly Page[]): Selection => ({
    kind: 'entries',
    entries: pages.map(({ id, updatedAt }) => ({ id, updatedAt })),
  })
  const trashed = async ({ call }: BootedPreset, headers: Headers): Promise<TrashEntry[]> =>
    (await answered<{ items: TrashEntry[] }>(call('listPagesTrash', 'GET /admin/pages/trash', { headers }))).items

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-bulk-restore-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it.each(DELIVERIES)(
    'takes a bulk delete back with %s: a page before the one below it, in every language, and nothing that was in the trash before',
    async (_label, features) => {
      const { instance, headers } = await booted({ features })
      const earlier = await add(instance, headers, 'earlier')
      await answered(instance.call('deletePage', 'DELETE /pages/:id', { headers, params: { id: earlier.id } }))
      const parent = await add(instance, headers, 'parent')
      const child = await add(instance, headers, 'child', { parent: parent.id })
      const deleted = await run(instance, headers, 'delete', versions([child, parent]))
      expect(deleted, JSON.stringify(deleted.failures)).toMatchObject({ done: 2, failed: 0 })
      expect((await read(instance, headers, child.id, 'de')).status).toBe(404)

      const restored = await run(instance, headers, 'restore', { kind: 'job', job: deleted.id })

      expect(restored, JSON.stringify(restored.failures)).toMatchObject({
        action: 'restore',
        total: 2,
        done: 2,
        failed: 0,
      })
      for (const { id, slug } of [
        { id: parent.id, slug: 'parent' },
        { id: child.id, slug: 'child' },
      ]) {
        expect(await answered<Page>(read(instance, headers, id, 'de'))).toMatchObject({
          title: `Seite ${slug}`,
          status: 'draft',
        })
        expect(await answered<Page>(read(instance, headers, id, 'en'))).toMatchObject({
          title: `Page ${slug}`,
          status: 'draft',
        })
      }
      expect((await answered<Page>(read(instance, headers, child.id, 'de'))).parent).toBe(parent.id)
      expect((await trashed(instance, headers)).map(({ documentId }) => documentId)).toEqual([earlier.id])
    },
    60_000,
  )

  it('puts a page back below its parent also when it was selected before it, with working copies on', async () => {
    const { instance, headers } = await booted({ features: ['eventsQueue'], workingCopy: true })
    const parent = await add(instance, headers, 'parent')
    const child = await add(instance, headers, 'child', { parent: parent.id })
    await run(instance, headers, 'delete', versions([child, parent]))
    const entries = await trashed(instance, headers)
    const selected = [child, parent].map(({ id }) => ({
      id: entries.find(({ documentId }) => documentId === id)?.id ?? '',
    }))

    const restored = await run(instance, headers, 'restore', { kind: 'entries', entries: selected })

    expect(restored, JSON.stringify(restored.failures)).toMatchObject({ done: 2, failed: 0 })
    expect(await answered<Page>(read(instance, headers, child.id, 'en'))).toMatchObject({
      title: 'Page child',
      parent: parent.id,
    })
  }, 60_000)

  it('brings selected entries back, names the one whose address is taken as the single action does, and goes on', async () => {
    const { instance, headers } = await booted({ features: ['eventsQueue'] })
    const pages = [await add(instance, headers, 'one'), await add(instance, headers, 'two')]
    await run(instance, headers, 'delete', versions(pages))
    await add(instance, headers, 'one')
    const entries = (await trashed(instance, headers)).filter(({ kind }) => kind === 'document')
    const taken = entries.find(({ documentId }) => documentId === pages[0]?.id)
    const single = await instance.call('restorePageFromTrash', 'POST /admin/pages/trash/:entry/restore', {
      headers,
      params: { entry: taken?.id ?? '' },
      body: {},
    })
    expect(single).toMatchObject({ status: 409, details: { reason: 'path' } })

    const job = await run(instance, headers, 'restore', { kind: 'entries', entries: entries.map(({ id }) => ({ id })) })

    expect(job).toMatchObject({ total: 2, done: 1, failed: 1 })
    expect(job.failures.items).toMatchObject([{ id: taken?.id, code: 'CONFLICT', details: single.details }])
    expect(job.failures.items[0]).not.toHaveProperty('written')
    expect((await read(instance, headers, pages[1]?.id ?? '', 'en')).status).toBe(200)
    expect((await read(instance, headers, pages[0]?.id ?? '', 'de')).status).toBe(404)
  }, 60_000)

  it('brings a page back live only when the request says so', async () => {
    const { instance, headers } = await booted({ features: ['eventsQueue'] })
    const draft = await add(instance, headers, 'one')
    const live = await answered<Page>(
      instance.call('updatePage', 'PATCH /pages/:id', {
        headers,
        params: { id: draft.id },
        query: { locale: 'de', expectedUpdatedAt: String(draft.updatedAt) },
        body: { locale: 'de', status: 'published' },
      }),
    )
    const { id: job } = await run(instance, headers, 'delete', versions([live]))

    const asked = await run(instance, headers, 'restore', { kind: 'job', job })
    expect(asked.failures.items).toMatchObject([{ code: 'CONFLICT', details: { reason: 'confirm' } }])

    expect(await run(instance, headers, 'restore', { kind: 'job', job }, { confirmed: 'true' })).toMatchObject({
      done: 1,
      failed: 0,
    })
    expect((await answered<Page>(read(instance, headers, live.id, 'de'))).status).toBe('published')
  }, 60_000)

  it('starts for nobody without the right to write the collection', async () => {
    const { instance, headers } = await booted()
    const page = await add(instance, headers, 'one')
    const { id: job } = await run(instance, headers, 'delete', versions([page]))
    await answered(
      instance.call('createUser', 'POST /users', {
        headers,
        body: { username: 'ada', password: "a reader's password", roles: ['reader'] },
      }),
    )
    expect(
      (await start(instance, await instance.login('ada', "a reader's password"), 'restore', { kind: 'job', job }))
        .status,
    ).toBe(403)
  }, 60_000)

  it.each([
    ['a page', 'POST /admin/pages/trash/:entry/restore', 'bulkRestorePageFromTrash'],
    ['a translation', 'POST /admin/pages/trash/:entry/restore-translation', 'bulkRestorePageTranslationFromTrash'],
  ])(
    'stops a stored job, and restores nothing past the route a project guards meanwhile for %s',
    async (_label, route, pipeline) => {
      const shop = defineModule({
        name: 'shop/default',
        provides: [],
        requires: [],
        configSchema: z.object({}),
        setup: () => Promise.resolve({}),
        steps: () => ({ wait: (ctx: Context) => Promise.resolve(ctx.fail('TRANSIENT', 'the shop is closed')) }),
        describe: () => ({
          wait: {
            summary: 'Wait for the shop',
            reads: [],
            writes: [],
            errors: [{ code: 'TRANSIENT', when: 'the shop is closed' }],
          },
        }),
      })
      const { instance: before, headers: admin } = await booted({
        ownModules: { './modules/shop/module.ts': shop },
        pipelines: (pipelines) =>
          pipelines.map((entry) =>
            entry.name === 'restorePageFromTrash'
              ? definePipeline({
                  name: entry.name,
                  steps: [...entry.steps.slice(0, 2), 'shop.wait', ...entry.steps.slice(2)],
                })
              : entry,
          ),
      })
      const page = await add(before, admin, 'one')
      const { id: job } = await run(before, admin, 'delete', versions([page]))
      const { id } = await answered<Job>(start(before, admin, 'restore', { kind: 'job', job }))
      await before.kestrel.stop()

      const { instance: after, headers } = await booted({
        pipelines: (pipelines) => [
          ...pipelines,
          definePipeline({
            name: 'guardedRestore',
            steps: ['authn.requireUser', 'authz.requireRole', 'authz.require:users.manage'],
          }),
        ],
        triggers: (triggers) =>
          triggers.map((trigger) =>
            'http' in trigger && trigger.http === route ? { ...trigger, pipeline: 'guardedRestore' } : trigger,
          ),
      })
      await after.kestrel.run('advanceBulkJobs', { trigger: { kind: 'cron', name: 'test' } })

      expect(await ended(after, headers, id, 'stopped')).toMatchObject({
        stop: { code: 'action-gone' },
        done: 0,
        failed: 0,
      })
      expect((await read(after, headers, page.id, 'de')).status).toBe(404)
      const names = after.kestrel.describe().pipelines.map(({ name }) => name)
      expect(names.filter((name) => /^(startBulkPageRestore|bulkRestorePage)/.test(name))).toEqual([])
      expect(names).toContain('startBulkPageDelete')
      expect(after.kestrel.warnings.filter(({ message }) => message.includes('bulkRestorePage'))).toEqual([
        expect.objectContaining({ check: 'preset/bulk-source-unrouted', pipeline }),
      ])
    },
    60_000,
  )
})
