import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { defineModule, effectiveModuleConfig } from '@michaelthielemann/kestrel'
import type { Context } from '@michaelthielemann/kestrel/context'
import { definePipeline } from '@michaelthielemann/kestrel/definePipeline'
import { ok } from '@michaelthielemann/kestrel/result'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { BACKGROUND_HEADER } from '@michaelthielemann/kestrel-contracts/helpers/session-headers'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'
import type { Feature, ModuleEntry, WorkflowEntry } from '#kestrel/pipelines'
import { tempDir } from '../../../test-setup/temp-dir.ts'

interface Job {
  id: string
  action: string
  total: number
  done: number
  failed: number
  state: string
  failures: { items: { id: string; code: string }[] }
}

type Headers = Record<string, string>

const BULK = '@michaelthielemann/kestrel-bulk-default'
const QUEUE = '@michaelthielemann/kestrel-events-queue'
const EDITOR_PASSWORD = "an editor's password"
const ROLES = { roles: { admin: ['*'], editor: ['pages.*', 'blog.*'] }, anonymous: ['media.read'] }

function valueOf<T>(result: unknown): T {
  return boundaryCast<T>(result, 'host')
}

describe('the bulk feature', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  const booted = async (options: BootOptions = {}): Promise<BootedPreset> => {
    preset = await bootPlaygroundPreset(appRoot, ROLES, options)
    return preset
  }

  const drafts = async (
    { call }: BootedPreset,
    headers: Headers,
    count: number,
  ): Promise<{ id: string; updatedAt: number }[]> => {
    const entries: { id: string; updatedAt: number }[] = []
    for (let index = 0; index < count; index += 1) {
      const created = await call('createPage', 'POST /pages', {
        headers,
        body: { title: `Page ${index}`, slug: `page-${index}`, status: 'draft' },
      })
      expect(created.status, created.error).toBe(200)
      const { id, updatedAt } = valueOf<{ id: string; updatedAt: number }>(created.result)
      entries.push({ id, updatedAt })
    }
    return entries
  }

  const start = async (
    { call }: BootedPreset,
    headers: Headers,
    action: string,
    entries: readonly { id: string; updatedAt?: number }[],
    body?: Record<string, unknown>,
  ) => {
    const pipeline = `startBulkPage${action
      .split('-')
      .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
      .join('')}`
    return call(pipeline, `POST /admin/pages/bulk/${action}`, {
      headers,
      body: {
        requestKey: `${action}-${entries.length}-${entries[0]?.id ?? ''}`,
        selection: { kind: 'entries', entries },
        ...(body === undefined ? {} : { body }),
      },
    })
  }

  const read = ({ call }: BootedPreset, headers: Headers, id: string) =>
    call('readBulkJob', 'GET /admin/bulk-jobs/:id', { headers, params: { id } })

  const ended = async (instance: BootedPreset, headers: Headers, id: string): Promise<Job> => {
    const deadline = Date.now() + 30_000
    for (;;) {
      const answer = await read(instance, headers, id)
      expect(answer.status, answer.error).toBe(200)
      const job = valueOf<Job>(answer.result)
      if (!['running', 'cancelling'].includes(job.state) || Date.now() > deadline) return job
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }

  const editor = async (
    instance: BootedPreset,
    admin: Headers,
    username = 'ada',
  ): Promise<{ id: string; headers: Headers }> => {
    const created = await instance.call('createUser', 'POST /users', {
      headers: admin,
      body: { username, password: EDITOR_PASSWORD, roles: ['editor'] },
    })
    expect(created.status, created.error).toBe(200)
    return { id: valueOf<{ id: string }>(created.result).id, headers: await instance.login(username, EDITOR_PASSWORD) }
  }

  const page = async ({ call }: BootedPreset, headers: Headers, id: string) =>
    call('readAnyPage', 'GET /admin/pages/:id', { headers, params: { id } })

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-bulk-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
  })

  afterEach(async () => {
    vi.useRealTimers()
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  const DELIVERIES: [string, Feature[]][] = [
    ['the event queue', ['eventsQueue']],
    ['direct events', []],
  ]

  it.each(DELIVERIES)(
    'publishes, takes back and deletes pages as jobs with %s',
    async (_label, features) => {
      const instance = await booted({ features })
      const admin = await instance.login('admin', ADMIN_PASSWORD)
      const { headers } = await editor(instance, admin)
      const entries = await drafts(instance, headers, 3)

      const started = await start(instance, headers, 'publish', entries)
      expect(started.status, started.error).toBe(200)
      const published = await ended(instance, headers, valueOf<Job>(started.result).id)
      expect(published).toMatchObject({ action: 'publish', total: 3, done: 3, failed: 0, state: 'finished' })
      const live = await Promise.all(
        entries.map(async ({ id }) =>
          valueOf<{ id: string; status: unknown; updatedAt: number }>((await page(instance, headers, id)).result),
        ),
      )
      expect(live.map((entry) => entry.status)).toEqual(['published', 'published', 'published'])

      const back = await start(
        instance,
        headers,
        'unpublish',
        live.map(({ id, updatedAt }) => ({ id, updatedAt })),
      )
      expect(await ended(instance, headers, valueOf<Job>(back.result).id)).toMatchObject({
        action: 'unpublish',
        done: 3,
        state: 'finished',
      })

      const drafted = await Promise.all(
        entries.map(async ({ id }) => valueOf<{ status: unknown }>((await page(instance, headers, id)).result).status),
      )
      expect(drafted).toEqual(['draft', 'draft', 'draft'])

      const current = await Promise.all(
        entries.map(async ({ id }) =>
          valueOf<{ id: string; updatedAt: number }>((await page(instance, headers, id)).result),
        ),
      )
      const removed = await start(
        instance,
        headers,
        'delete',
        current.map(({ id, updatedAt }) => ({ id, updatedAt })),
      )
      expect(await ended(instance, headers, valueOf<Job>(removed.result).id)).toMatchObject({
        action: 'delete',
        done: 3,
        state: 'finished',
      })
      expect((await page(instance, headers, entries[0]?.id ?? '')).status).toBe(404)
      const trash = valueOf<{ total: number }>(
        (await instance.call('listPagesTrash', 'GET /admin/pages/trash', { headers })).result,
      )
      expect(trash.total).toBe(3)
    },
    60_000,
  )

  it('runs the transitions of a workflow behind their own permission', async () => {
    const instance = await booted({ features: ['eventsQueue', 'workflow'] })
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const entries = await drafts(instance, headers, 2)
    expect(await start(instance, headers, 'transition-publish', entries, { comment: 'Go' })).toMatchObject({
      status: 400,
      code: 'VALIDATION',
      details: { reason: 'comment-not-taken', transition: 'publish' },
    })
    const started = await start(instance, headers, 'transition-publish', entries)
    expect(started.status, started.error).toBe(200)
    expect(await ended(instance, headers, valueOf<Job>(started.result).id)).toMatchObject({
      action: 'transition-publish',
      done: 2,
      state: 'finished',
    })
  }, 60_000)

  it('runs a transition named delete as that transition, and deletes no page', async () => {
    const pages: WorkflowEntry = {
      field: 'status',
      live: 'published',
      initial: 'draft',
      transitions: {
        publish: { from: 'draft', to: 'published', permission: 'pages.publish' },
        delete: { from: 'draft', to: 'published', permission: 'pages.publish' },
      },
    }
    const instance = await booted({
      features: ['eventsQueue', 'workflow', 'trash'],
      workflow: { pages },
      transitionLabels: { delete: { de: 'Ausmustern', en: 'Retire' } },
    })
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const started = await start(instance, headers, 'transition-delete', await drafts(instance, headers, 2))
    expect(started.status, started.error).toBe(200)
    expect(await ended(instance, headers, valueOf<Job>(started.result).id)).toMatchObject({
      done: 2,
      state: 'finished',
    })
    const listed = valueOf<{ items: { status: string }[] }>(
      (await instance.call('listPages', 'GET /pages', { headers })).result,
    )
    expect(listed.items.map(({ status }) => status)).toEqual(['published', 'published'])
    expect(instance.kestrel.warnings).toEqual([])
  }, 60_000)

  it('deletes no page saved elsewhere since, with a job and with a request of its own, and one without a version as before', async () => {
    const instance = await booted()
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const entries = await drafts(instance, headers, 3)
    const [saved, fresh, plain] = entries
    if (saved === undefined || fresh === undefined || plain === undefined) throw new Error('no pages')
    const changed = await instance.call('updatePage', 'PUT /pages/:id', {
      headers,
      params: { id: saved.id },
      query: { expectedUpdatedAt: String(saved.updatedAt) },
      body: { title: 'Changed' },
    })
    expect(changed.status, changed.error).toBe(200)
    const remove = (id: string, query: Record<string, string> = {}) =>
      instance.call('deletePage', 'DELETE /pages/:id', { headers, params: { id }, query })

    const refused = await remove(saved.id, { expectedUpdatedAt: String(saved.updatedAt) })
    expect(refused).toMatchObject({ status: 409, code: 'CONFLICT', details: { reason: 'stale' } })
    expect((await page(instance, headers, saved.id)).status).toBe(200)

    const started = await start(instance, headers, 'delete', [saved, fresh])
    expect(started.status, started.error).toBe(200)
    const job = await ended(instance, headers, valueOf<Job>(started.result).id)
    expect(job).toMatchObject({
      done: 1,
      failed: 1,
      failures: {
        items: [{ id: saved.id, code: 'CONFLICT', step: 'content.expect:pages', details: { reason: 'stale' } }],
      },
    })

    expect((await remove(plain.id)).status).toBe(200)
    expect((await page(instance, headers, plain.id)).status).toBe(404)
  })

  it('refuses a start without the permission of the action', async () => {
    preset = await bootPlaygroundPreset(appRoot, {
      roles: { admin: ['*'], editor: ['pages.read', 'pages.manage', 'pages.write'] },
      anonymous: ['media.read'],
    })
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    const entries = await drafts(preset, admin, 1)
    const { headers } = await editor(preset, admin)
    expect((await start(preset, headers, 'delete', entries)).status).toBe(403)
    expect((await start(preset, headers, 'publish', entries, { status: 'published' })).status).toBe(200)
  }, 60_000)

  it('refuses a start whose body names another state than the action, and stores no job', async () => {
    const instance = await booted()
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const refused = await start(instance, headers, 'publish', await drafts(instance, headers, 1), {
      status: 'draft',
      locale: 'de',
    })
    expect(refused.status).toBe(400)
    expect(refused.details).toEqual({ reason: 'body-fixed', field: 'status', value: 'published' })
    expect(
      valueOf<{ total: number }>((await instance.call('listBulkJobs', 'GET /admin/bulk-jobs', { headers })).result)
        .total,
    ).toBe(0)
  }, 60_000)

  it("answers 404 for the job of somebody else, for an administrator too, and lists only the caller's own", async () => {
    const instance = await booted({ features: ['eventsQueue'] })
    const admin = await instance.login('admin', ADMIN_PASSWORD)
    const { headers } = await editor(instance, admin)
    const { id } = valueOf<Job>(
      (await start(instance, headers, 'publish', await drafts(instance, headers, 1), { status: 'published' })).result,
    )
    await ended(instance, headers, id)

    expect((await read(instance, admin, id)).status).toBe(404)
    for (const [pipeline, verb] of [
      ['cancelBulkJob', 'cancel'],
      ['retryBulkJob', 'retry'],
      ['removeBulkJob', 'remove'],
    ] as const) {
      expect(
        (await instance.call(pipeline, `POST /admin/bulk-jobs/:id/${verb}`, { headers: admin, params: { id } })).status,
        verb,
      ).toBe(404)
    }
    const list = async (caller: Headers) =>
      valueOf<{ total: number }>(
        (await instance.call('listBulkJobs', 'GET /admin/bulk-jobs', { headers: caller })).result,
      ).total
    expect(await list(admin)).toBe(0)
    expect(await list(headers)).toBe(1)
  }, 60_000)

  it('removes the jobs of a deleted account', async () => {
    const instance = await booted()
    const admin = await instance.login('admin', ADMIN_PASSWORD)
    const { id: userId, headers } = await editor(instance, admin)
    const { id } = valueOf<Job>(
      (await start(instance, headers, 'publish', await drafts(instance, headers, 1), { status: 'published' })).result,
    )
    await ended(instance, headers, id)
    expect(
      (
        await instance.call('confirmPassword', 'POST /me/confirm-password', {
          headers: admin,
          body: { password: ADMIN_PASSWORD },
        })
      ).status,
    ).toBe(200)
    const removed = await instance.call('deleteUser', 'DELETE /users/:id', { headers: admin, params: { id: userId } })
    expect(removed.status, removed.error).toBe(200)
    const jobs = () => {
      const db = new DatabaseSync(join(appRoot, 'kestrel.db'), { readOnly: true })
      try {
        return db.prepare('SELECT COUNT(*) AS n FROM bulk_jobs').get()?.n
      } finally {
        db.close()
      }
    }
    await vi.waitFor(() => expect(jobs()).toBe(0), { timeout: 10_000 })
  }, 60_000)

  it('writes the audit entry of each single action by the person who started the job, and none for the job', async () => {
    const audited: { event: unknown; identityId: unknown }[] = []
    const logger = {
      step: () => {},
      warn: () => {},
      error: () => {},
      info: (message: string, data?: Record<string, unknown>) => {
        if (message === 'audit' && data !== undefined) audited.push({ event: data.event, identityId: data.identityId })
      },
    }
    const instance = await booted({ features: ['eventsQueue'], audit: { recordChanges: true }, logger })
    const admin = await instance.login('admin', ADMIN_PASSWORD)
    const { id: userId, headers } = await editor(instance, admin)
    const entries = await drafts(instance, headers, 2)
    await vi.waitFor(() => expect(audited).toHaveLength(3), { timeout: 10_000 })
    audited.length = 0
    const { id } = valueOf<Job>((await start(instance, headers, 'delete', entries)).result)
    expect(await ended(instance, headers, id)).toMatchObject({ done: 2, state: 'finished' })
    await vi.waitFor(() => expect(audited.filter((entry) => entry.event === 'page.deleted')).toHaveLength(2), {
      timeout: 10_000,
    })
    expect(audited).toEqual([
      { event: 'page.deleted', identityId: userId },
      { event: 'page.deleted', identityId: userId },
    ])
  }, 60_000)

  it('tells only the person who started a job that some of it failed, and says nothing about a job that succeeded', async () => {
    const instance = await booted({ features: ['eventsQueue'] })
    const admin = await instance.login('admin', ADMIN_PASSWORD)
    const { headers } = await editor(instance, admin)
    const [first, second] = await drafts(instance, headers, 2)
    if (first === undefined || second === undefined) throw new Error('expected two drafts')
    const inbox = async (caller: Headers) =>
      valueOf<{ items: { type: string; params: Record<string, unknown> }[] }>(
        (await instance.call('inboxMessages', 'GET /admin/inbox', { headers: caller })).result,
      ).items.filter((item) => item.type === 'bulk.finished')

    const good = valueOf<Job>((await start(instance, headers, 'publish', [first], { status: 'published' })).result)
    expect(await ended(instance, headers, good.id)).toMatchObject({ failed: 0, state: 'finished' })

    const bad = valueOf<Job>(
      (
        await start(instance, headers, 'publish', [{ ...second, updatedAt: second.updatedAt - 1 }], {
          status: 'published',
        })
      ).result,
    )
    const failed = await ended(instance, headers, bad.id)
    expect(failed).toMatchObject({ failed: 1, state: 'finished' })
    expect(failed.failures.items).toMatchObject([{ id: second.id, code: 'CONFLICT' }])
    await vi.waitFor(async () => expect(await inbox(headers)).toHaveLength(1), { timeout: 10_000 })
    expect((await inbox(headers))[0]?.params).toEqual({
      action: 'publish',
      collection: 'pages',
      jobId: bad.id,
      state: 'finished',
      failed: 1,
    })
    expect(await inbox(admin)).toEqual([])
  }, 60_000)

  it('does not keep an idle session alive when the admin polls a job in the background', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const instance = await booted({ session: { idleTimeoutSeconds: 900 } })
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const { id } = valueOf<Job>(
      (await start(instance, headers, 'publish', await drafts(instance, headers, 1), { status: 'published' })).result,
    )
    const background = { ...headers, [BACKGROUND_HEADER]: '1' }
    const idle = async () =>
      valueOf<{ idleRemainingSeconds: number }>(
        (await instance.call('sessionTimes', 'GET /me/session', { headers: background })).result,
      ).idleRemainingSeconds
    vi.setSystemTime(Date.now() + 300_000)
    expect((await read(instance, background, id)).status).toBe(200)
    expect((await instance.call('listBulkJobs', 'GET /admin/bulk-jobs', { headers: background })).status).toBe(200)
    expect(await idle()).toBeLessThanOrEqual(600)
    vi.setSystemTime(Date.now() + 700_000)
    expect((await read(instance, background, id)).status).toBe(401)
  }, 60_000)

  it('adds its tables to an existing database at the next start and changes nothing else in it', async () => {
    const before = await booted({ features: ['eventsQueue'], without: ['bulk'] })
    const headers = await before.login('admin', ADMIN_PASSWORD)
    const entries = await drafts(before, headers, 1)
    const names = before.kestrel.describe()
    expect(names.modules.map((module) => module.name)).not.toContain('bulk/default')
    expect(names.pipelines.filter((pipeline) => /bulk/i.test(pipeline.name))).toEqual([])
    expect(names.triggers.crons.filter((cron) => /bulk/i.test(cron.pipeline))).toEqual([])
    await before.kestrel.stop()
    const tables = () => {
      const db = new DatabaseSync(join(appRoot, 'kestrel.db'), { readOnly: true })
      try {
        return db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
          .all()
          .map((row) => String(row.name))
      } finally {
        db.close()
      }
    }
    const existing = tables()
    expect(existing.filter((name) => name.startsWith('bulk_'))).toEqual([])

    const instance = await booted({ features: ['eventsQueue'] })
    expect(tables().filter((name) => !existing.includes(name))).toEqual(['bulk_entries', 'bulk_jobs'])
    const { id } = valueOf<Job>((await start(instance, headers, 'publish', entries, { status: 'published' })).result)
    expect(await ended(instance, headers, id)).toMatchObject({ done: 1, state: 'finished' })
  }, 60_000)

  it('adds no boot warning', async () => {
    const without = await booted({ features: ['eventsQueue'], without: ['bulk'] })
    const { warnings } = without.kestrel
    await without.kestrel.stop()
    const instance = await booted({ features: ['eventsQueue'] })
    expect(instance.kestrel.warnings).toEqual(warnings)
  }, 60_000)

  it("runs a project's own pipeline for each entry", async () => {
    const instance = await booted({
      pipelines: (pipelines) =>
        pipelines.map((pipeline) =>
          pipeline.name === 'deletePage'
            ? definePipeline({
                name: 'deletePage',
                steps: [...pipeline.steps.slice(0, 2), 'authz.require:pages.publish', ...pipeline.steps.slice(2)],
              })
            : pipeline,
        ),
    })
    const derived = instance.kestrel.describe().pipelines.find((pipeline) => pipeline.name === 'bulkDeletePage')
    expect(derived?.steps.map((step) => step.spec).slice(0, 4)).toEqual([
      'bulk.loadEntry:bulkDeletePage',
      'authn.identifyActor',
      'authz.requireRole',
      'authz.require:pages.publish',
    ])
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const { id } = valueOf<Job>((await start(instance, headers, 'delete', await drafts(instance, headers, 1))).result)
    expect(await ended(instance, headers, id)).toMatchObject({ done: 1, state: 'finished' })
  }, 60_000)

  it("starts with a project's own pipeline no job can run, leaves that action to the browser and says so", async () => {
    const instance = await booted({
      pipelines: (pipelines) =>
        pipelines.map((pipeline) =>
          pipeline.name === 'deletePage'
            ? definePipeline({
                name: 'deletePage',
                steps: [...pipeline.steps.slice(0, 2), 'authn.requireRecentAuth:900', ...pipeline.steps.slice(2)],
              })
            : pipeline,
        ),
    })
    const names = instance.kestrel.describe().pipelines.map((pipeline) => pipeline.name)
    expect(names).toContain('deletePage')
    expect(names).not.toContain('startBulkPageDelete')
    expect(names).toContain('startBulkBlogDelete')
    const named = instance.kestrel.warnings.filter(({ message }) => message.includes('bulkDeletePage'))
    expect(named).toEqual([
      expect.objectContaining({ code: 'host-warning', check: 'preset/bulk-not-derivable', pipeline: 'bulkDeletePage' }),
    ])
    expect(named[0]?.message).toContain('authn.requireRecentAuth')
    expect(named[0]).toHaveProperty('hint')
  }, 60_000)

  it('deletes no page past the route a project guards, and leaves that action out', async () => {
    const instance = await booted({
      pipelines: (pipelines) => [
        ...pipelines,
        definePipeline({
          name: 'guardedDeletePage',
          steps: ['authn.requireUser', 'authz.requireRole', 'authz.require:users.manage'],
        }),
      ],
      triggers: (triggers) =>
        triggers.map((trigger) =>
          'http' in trigger && trigger.http === 'DELETE /pages/:id'
            ? { ...trigger, pipeline: 'guardedDeletePage' }
            : trigger,
        ),
    })
    const names = instance.kestrel.describe().pipelines.map((pipeline) => pipeline.name)
    expect(names).toContain('deletePage')
    expect(names).not.toContain('startBulkPageDelete')
    expect(names).not.toContain('bulkDeletePage')
    expect(names).toContain('startBulkPagePublish')
    const named = instance.kestrel.warnings.filter((warning) => warning.message.includes('bulkDeletePage'))
    expect(named).toEqual([
      expect.objectContaining({
        code: 'host-warning',
        check: 'preset/bulk-source-unrouted',
        pipeline: 'bulkDeletePage',
      }),
    ])
  }, 60_000)

  const byHand = (modules: ModuleEntry[]): ModuleEntry[] =>
    modules.map((entry) =>
      [BULK, QUEUE].includes(entry.use) ? { use: entry.use, config: effectiveModuleConfig(entry) } : entry,
    )

  it.each([
    ['composed by the preset', undefined],
    ['written by hand', byHand],
  ])(
    'stops a stored job, and deletes no page past the route a project guards meanwhile, with the routes %s',
    async (_label, modules) => {
      const shop = defineModule({
        name: 'shop/default',
        provides: [],
        requires: [],
        configSchema: z.object({}),
        setup: () => Promise.resolve({}),
        steps: () => ({ wait: (ctx: Context) => Promise.resolve(ctx.fail('TRANSIENT', 'the shop is closed')) }),
        describe: () => ({ wait: { summary: 'Wait for the shop', reads: [], writes: [], effect: 'read' } }),
      })
      const wiring = modules === undefined ? {} : { modules }
      const before = await booted({
        ...wiring,
        ownModules: { './modules/shop/module.ts': shop },
        pipelines: (pipelines) =>
          pipelines.map((pipeline) =>
            pipeline.name === 'deletePage'
              ? definePipeline({
                  name: 'deletePage',
                  steps: [...pipeline.steps.slice(0, 3), 'shop.wait', ...pipeline.steps.slice(3)],
                })
              : pipeline,
          ),
      })
      const admin = await before.login('admin', ADMIN_PASSWORD)
      const pages = await drafts(before, admin, 2)
      const { id } = valueOf<Job>((await start(before, admin, 'delete', pages)).result)
      await before.kestrel.stop()
      const after = await booted({
        ...wiring,
        pipelines: (pipelines) => [
          ...pipelines,
          definePipeline({
            name: 'guardedDeletePage',
            steps: ['authn.requireUser', 'authz.requireRole', 'authz.require:users.manage'],
          }),
        ],
        triggers: (triggers) =>
          triggers.map((trigger) =>
            'http' in trigger && trigger.http === 'DELETE /pages/:id'
              ? { ...trigger, pipeline: 'guardedDeletePage' }
              : trigger,
          ),
      })
      await after.kestrel.run('advanceBulkJobs', { trigger: { kind: 'cron', name: 'test' } })
      const headers = await after.login('admin', ADMIN_PASSWORD)
      expect(await ended(after, headers, id)).toMatchObject({
        state: 'stopped',
        stop: { code: 'action-gone' },
        done: 0,
        failed: 0,
      })
      for (const page of pages)
        expect(
          (await after.call('readAnyPage', 'GET /admin/pages/:id', { headers, params: { id: page.id } })).status,
        ).toBe(200)
      expect(after.kestrel.describe().pipelines.map((pipeline) => pipeline.name)).not.toContain('bulkDeletePage')
    },
    60_000,
  )

  it("runs a job a pipeline of the project's own starts past the route the project guards, and says that it does", async () => {
    const instance = await booted({
      pipelines: (pipelines) => [
        ...pipelines,
        definePipeline({
          name: 'guardedDeletePage',
          steps: ['authn.requireUser', 'authz.requireRole', 'authz.require:users.manage'],
        }),
        definePipeline({
          name: 'clearPages',
          steps: [
            'authn.requireUser',
            'authz.requireRole',
            'authz.require:users.manage',
            'bulk.start:bulkDeletePage?action=clear',
          ],
        }),
      ],
      triggers: (triggers) => [
        ...triggers.map((trigger) =>
          'http' in trigger && trigger.http === 'DELETE /pages/:id'
            ? { ...trigger, pipeline: 'guardedDeletePage' }
            : trigger,
        ),
        { http: 'POST /admin/pages/clear', pipeline: 'clearPages' },
      ],
    })
    const headers = await instance.login('admin', ADMIN_PASSWORD)
    const started = await instance.call('clearPages', 'POST /admin/pages/clear', {
      headers,
      body: { requestKey: 'clear', selection: { kind: 'entries', entries: await drafts(instance, headers, 2) } },
    })
    expect(started.status, started.error).toBe(200)
    expect(await ended(instance, headers, valueOf<Job>(started.result).id)).toMatchObject({
      action: 'clear',
      done: 2,
      state: 'finished',
    })
    const named = instance.kestrel.warnings.filter((warning) => warning.message.includes('bulkDeletePage'))
    expect(named).toEqual([
      expect.objectContaining({ check: 'preset/bulk-source-unrouted', pipeline: 'bulkDeletePage' }),
    ])
    expect(named[0]?.message).toContain('"clearPages"')
  }, 60_000)

  it("does not start when a pipeline of the project's own starts an action no job can run, and says why", async () => {
    const clearPages = definePipeline({
      name: 'clearPages',
      steps: [
        'authn.requireUser',
        'authz.requireRole',
        'authz.require:users.manage',
        'bulk.start:bulkDeletePage?action=clear',
      ],
    })
    await expect(
      booted({
        pipelines: (pipelines) => [
          ...pipelines.map((pipeline) =>
            pipeline.name === 'deletePage'
              ? definePipeline({
                  name: 'deletePage',
                  steps: [...pipeline.steps.slice(0, 2), 'authn.requireRecentAuth:900', ...pipeline.steps.slice(2)],
                })
              : pipeline,
          ),
          clearPages,
        ],
      }),
    ).rejects.toThrow('bulkDeletePage cannot be derived: the step authn.requireRecentAuth:900 of "deletePage" reads')
  }, 60_000)

  it("starts with a step of the project's own that reads the request, and leaves that action to the browser", async () => {
    const shop = defineModule({
      name: 'shop/default',
      provides: [],
      requires: [],
      configSchema: z.object({}),
      setup: () => Promise.resolve({}),
      steps: () => ({ note: (ctx) => Promise.resolve(ok(ctx)) }),
      describe: () => ({ note: { summary: 'Note who deletes', reads: ['headers'], writes: [] } }),
    })
    const instance = await booted({
      ownModules: { './modules/shop/module.ts': shop },
      pipelines: (pipelines) =>
        pipelines.map((pipeline) =>
          pipeline.name === 'deletePage'
            ? definePipeline({
                name: 'deletePage',
                steps: [...pipeline.steps.slice(0, 2), 'shop.note', ...pipeline.steps.slice(2)],
              })
            : pipeline,
        ),
    })
    const names = instance.kestrel.describe().pipelines.map((pipeline) => pipeline.name)
    expect(names).not.toContain('startBulkPageDelete')
    expect(names).toContain('startBulkBlogDelete')
    const named = instance.kestrel.warnings.filter(({ message }) => message.includes('bulkDeletePage'))
    expect(named).toHaveLength(1)
    expect(named[0]?.message).toContain('shop.note')
  }, 60_000)
})
