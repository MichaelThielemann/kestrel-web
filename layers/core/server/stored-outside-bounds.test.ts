import { createHash } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isBinaryResult, silentLogger } from '@michaelthielemann/kestrel'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { isOk } from '@michaelthielemann/kestrel/result'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'
import { versionIn } from './__fixtures__/versioned'

type Headers = Record<string, string>

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const FIELDS: BootOptions['pageFields'] = { score: { type: 'number' }, tags: { type: 'json' }, note: { type: 'text' } }
const rowsOf = (fields: Record<string, SerializedField>, min?: number): Partial<Record<string, object>> => ({
  tags: { type: 'repeater', options: { fields, ...(min === undefined ? {} : { min }) } },
})
const OPEN: BootOptions['pageOverrides'] = {
  score: { options: { integer: false } },
  ...rowsOf({ label: field('text'), old: field('text') }),
}
const BOUNDED: BootOptions['pageOverrides'] = {
  note: { options: { minLength: 3 } },
  ...rowsOf({ label: field('text', { options: { maxLength: 3 } }) }, 2),
}
const OUTSIDE = { score: 1.5, note: 'ab', tags: [{ label: 'too long', old: 'x' }] }

const valueOf = <T>(result: unknown): T => boundaryCast<T>(result, 'host')

describe('a page stored outside the bounds its fields have since', () => {
  let appRoot = ''
  let preset: BootedPreset | undefined

  async function start(
    pageOverrides: BootOptions['pageOverrides'],
    options: BootOptions = {},
  ): Promise<{ booted: BootedPreset; headers: Headers }> {
    await preset?.kestrel.stop()
    preset = undefined
    const booted = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      {
        pageFields: FIELDS,
        pageOverrides,
        logger: silentLogger,
        features: ['eventsQueue', 'workflow', 'transfer'],
        ...options,
      },
    )
    preset = booted
    return { booted, headers: await booted.login('admin', ADMIN_PASSWORD) }
  }

  async function transferred(
    { kestrel }: BootedPreset,
    readJob: () => ReturnType<BootedPreset['call']>,
    phase: string,
  ): Promise<{ phase: string }> {
    const deadline = Date.now() + 30_000
    for (;;) {
      await kestrel.run('advanceTransfers', { trigger: { kind: 'cron', name: 'advanceTransfers' } })
      const job = valueOf<{ phase: string }>((await readJob()).result)
      if ([phase, 'failed'].includes(job.phase) || Date.now() > deadline) return job
      await new Promise((done) => setTimeout(done, 50))
    }
  }

  const read = async ({ call }: BootedPreset, headers: Headers, id: string) =>
    call('readAnyPage', 'GET /admin/pages/:id', { headers, params: { id }, query: { locale: 'de' } })

  async function storedOutside(
    options: BootOptions = {},
  ): Promise<{ id: string; booted: BootedPreset; headers: Headers }> {
    const { booted, headers } = await start(OPEN, options)
    const created = await booted.call('createPage', 'POST /pages', {
      headers,
      body: { locale: 'de', slug: 'outside', title: 'Outside', status: 'draft', body: [], ...OUTSIDE },
    })
    expect(created.status, created.error).toBe(200)
    return { id: valueOf<{ id: string }>(created.result).id, booted, headers }
  }

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-stored-outside-bounds-')
    const schemaFile = join(appRoot, 'pages.body.json')
    writeFileSync(schemaFile, JSON.stringify(blockSchema([{ name: 'text', fields: {} }])))
    vi.stubEnv('KESTREL_APP_ROOT', appRoot)
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', schemaFile)
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    vi.unstubAllEnvs()
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('goes live as a bulk job, which writes the status alone', async () => {
    const { id } = await storedOutside()
    const { booted, headers } = await start(BOUNDED)
    const updatedAt = Number(versionIn(await read(booted, headers, id)))
    const started = await booted.call('startBulkPageTransitionPublish', 'POST /admin/pages/bulk/transition-publish', {
      headers,
      body: { requestKey: 'publish', selection: { kind: 'entries', entries: [{ id, updatedAt }] } },
    })
    expect(started.status, started.error).toBe(200)
    const job = valueOf<{ id: string }>(started.result).id
    await vi.waitFor(
      async () =>
        expect(
          (await booted.call('readBulkJob', 'GET /admin/bulk-jobs/:id', { headers, params: { id: job } })).result,
        ).toMatchObject({ state: 'finished', done: 1, failed: 0 }),
      { timeout: 20_000 },
    )
    expect((await read(booted, headers, id)).result).toMatchObject({ status: 'published', ...OUTSIDE })
  }, 60_000)

  it('goes live at its planned time', async () => {
    const { id } = await storedOutside()
    const { booted, headers } = await start(BOUNDED)
    const planned = await booted.call(
      'scheduleTransitionPagePublish',
      'PUT /admin/pages/:id/transitions/publish/schedule',
      { headers, params: { id }, query: { locale: 'de' }, body: { at: Date.now() + 60_000 } },
    )
    expect(planned.status, planned.error).toBe(200)
    const moved = await booted.kestrel.contracts
      .find(PERSISTENCE)
      ?.updateMany('workflow_schedules', { documentId: id }, { at: Date.now() - 1000 })
    if (moved === undefined || !isOk(moved)) throw new Error('expected moving the schedule to succeed')
    expect(
      (await booted.kestrel.run('emitDueTransitions', { trigger: { kind: 'cron', name: '* * * * *' } })).status,
    ).toBe(200)
    await vi.waitFor(
      async () => expect((await read(booted, headers, id)).result).toMatchObject({ status: 'published', ...OUTSIDE }),
      { timeout: 20_000 },
    )
  }, 60_000)

  it('is refused by an import, which carries every field, naming the entry and the field, and stays as it is', async () => {
    const { id, booted: open, headers: opened } = await storedOutside()
    const started = await open.call('startTransferExport', 'POST /admin/transfer/exports', {
      headers: opened,
      body: { content: ['pages'], locales: ['de'] },
    })
    expect(started.status, started.error).toBe(200)
    const exportId = valueOf<{ id: string }>(started.result).id
    expect(
      (
        await transferred(
          open,
          () =>
            open.call('readTransferExport', 'GET /admin/transfer/exports/:id', {
              headers: opened,
              params: { id: exportId },
            }),
          'finished',
        )
      ).phase,
    ).toBe('finished')
    const part = await open.call('downloadTransferExport', 'GET /admin/transfer/exports/:id/parts', {
      headers: opened,
      params: { id: exportId },
      payload: { part: 0 },
      query: { part: '0' },
    })
    if (!isBinaryResult(part.result)) throw new Error('expected the export part as a binary answer')
    const file = part.result.data

    const { booted, headers } = await start(BOUNDED)
    const changed = await booted.call('updatePage', 'PATCH /pages/:id', {
      headers,
      params: { id },
      query: { locale: 'de', expectedUpdatedAt: versionIn(await read(booted, headers, id)) },
      body: { locale: 'de', title: 'Changed' },
    })
    expect(changed.status, changed.error).toBe(200)
    const { id: jobId } = valueOf<{ id: string }>(
      (
        await booted.call('createTransferUpload', 'POST /admin/transfer/uploads', {
          headers,
          body: { size: file.length, sha256: createHash('sha256').update(file).digest('hex') },
        })
      ).result,
    )
    const params = { id: jobId }
    expect(
      (
        await booted.call('uploadTransferPart', 'POST /admin/transfer/uploads/:id/parts', {
          headers,
          params,
          payload: { part: '0' },
          body: { part: '0' },
          files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: file }],
        })
      ).status,
    ).toBe(200)
    expect(
      (await booted.call('stageTransfer', 'POST /admin/transfer/jobs/:id/stage', { headers, params })).status,
    ).toBe(200)
    expect(
      (
        await booted.call('checkTransferJob', 'POST /admin/transfer/jobs/:id/check', {
          headers,
          params,
          body: { mode: 'migration' },
        })
      ).status,
    ).toBe(200)
    const job = () => booted.call('readTransferJob', 'GET /admin/transfer/jobs/:id', { headers, params })
    expect((await transferred(booted, job, 'checked')).phase).toBe('checked')
    const report = await booted.call('readTransferReport', 'GET /admin/transfer/jobs/:id/report', { headers, params })
    expect(report.result).toMatchObject({
      total: 1,
      items: [
        {
          sourceId: id,
          check: 'invalid',
          failure: {
            message: 'pages.note: / must NOT have fewer than 3 characters',
            fields: [{ field: 'note', message: 'must NOT have fewer than 3 characters' }],
          },
        },
      ],
    })
    const confirmed = await booted.call('confirmTransferJob', 'POST /admin/transfer/jobs/:id/confirm', {
      headers,
      params,
      body: { conflictMode: 'overwrite' },
    })
    expect(confirmed.status, confirmed.error).toBe(200)
    expect((await transferred(booted, job, 'finished')).phase).toBe('finished')
    expect((await read(booted, headers, id)).result).toMatchObject({ title: 'Changed' })
  }, 60_000)

  it('stops the start in a migration that writes a value outside the bound, naming the entry and the field, and passes one that writes another field', async () => {
    const { id } = await storedOutside({ migrations: { migrations: [] } })
    const migration = (name: string, change: Record<string, unknown>) => ({
      id: name,
      collection: 'pages',
      up: ({ document }: { document: Record<string, unknown> }) => ({ ...document, ...change }),
    })
    const passed = await start(BOUNDED, { migrations: { migrations: [migration('retitle', { title: 'Moved' })] } })
    expect((await read(passed.booted, passed.headers, id)).result).toMatchObject({ title: 'Moved', ...OUTSIDE })
    const rescored = start(BOUNDED, {
      migrations: { migrations: [migration('retitle', { title: 'Moved' }), migration('rescore', { score: 2.5 })] },
    })
    await expect(rescored).rejects.toThrow(`"rescore" failed on pages/${id} locale de: score / must be integer`)
  }, 60_000)
})
