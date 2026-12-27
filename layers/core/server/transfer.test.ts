import { createHash } from 'node:crypto'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { isBinaryResult } from '@michaelthielemann/kestrel'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

interface Job {
  id: string
  phase: string
  parts: number
  summary: unknown
}

function job(result: unknown): Job {
  return boundaryCast<Job>(result, 'host')
}

async function until(preset: BootedPreset, read: () => Promise<Job>, phases: readonly string[]): Promise<Job> {
  const deadline = Date.now() + 30_000
  for (;;) {
    await preset.kestrel.run('advanceTransfers', { trigger: { kind: 'cron', name: 'advanceTransfers' } })
    const current = await read()
    if (phases.includes(current.phase) || Date.now() > deadline) return current
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

describe('the transfer feature', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-transfer-')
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

  it('boots the import, check and export pipelines derived from the composed ones and adds no boot warning', async () => {
    const queued = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue'] })
    const without = queued.kestrel.warnings
    await queued.kestrel.stop()
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer'] })
    expect(preset.kestrel.warnings).toEqual(without)
    const names = new Set(preset.kestrel.describe().pipelines.map((pipeline) => pipeline.name))
    for (const name of [
      'importCreatePage',
      'checkCreatePage',
      'importUpdateBlog',
      'importSetSettings',
      'importMedia',
      'importMediaFraming',
      'importUser',
      'importActivateUser',
      'importDeactivateUser',
      'exportPages',
      'exportSettings',
      'exportMediaItems',
      'exportUsers',
    ]) {
      expect(names.has(name), name).toBe(true)
    }
  }, 60_000)

  it('exports a page through the HTTP routes and checks the file for an import', async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer'] })
    const booted = preset
    const { call } = booted
    const headers = await booted.login('admin', ADMIN_PASSWORD)
    const page = await call('createPage', 'POST /pages', {
      headers,
      body: { title: 'Start', slug: 'start', status: 'draft' },
    })
    expect(page.status).toBe(200)

    const started = await call('startTransferExport', 'POST /admin/transfer/exports', {
      headers,
      body: { content: ['pages'], locales: ['de'] },
    })
    expect(started.status, started.error).toBe(200)
    const exportId = job(started.result).id
    const exported = await until(
      booted,
      async () =>
        job(
          (await call('readTransferExport', 'GET /admin/transfer/exports/:id', { headers, params: { id: exportId } }))
            .result,
        ),
      ['finished', 'failed'],
    )
    expect(exported.phase).toBe('finished')
    const part = await call('downloadTransferExport', 'GET /admin/transfer/exports/:id/parts', {
      headers,
      params: { id: exportId },
      payload: { part: 0 },
      query: { part: '0' },
    })
    expect(part.status, part.error).toBe(200)
    if (!isBinaryResult(part.result)) throw new Error('expected the export part as a binary answer')
    const file = part.result.data
    expect(exported.parts).toBe(1)

    const upload = await call('createTransferUpload', 'POST /admin/transfer/uploads', {
      headers,
      body: { size: file.length, sha256: createHash('sha256').update(file).digest('hex') },
    })
    expect(upload.status, upload.error).toBe(200)
    const jobId = job(upload.result).id
    const sent = await call('uploadTransferPart', 'POST /admin/transfer/uploads/:id/parts', {
      headers,
      params: { id: jobId },
      payload: { part: '0' },
      body: { part: '0' },
      files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: file }],
    })
    expect(sent.status, sent.error).toBe(200)
    expect(
      (await call('stageTransfer', 'POST /admin/transfer/jobs/:id/stage', { headers, params: { id: jobId } })).status,
    ).toBe(200)
    const check = await call('checkTransferJob', 'POST /admin/transfer/jobs/:id/check', {
      headers,
      params: { id: jobId },
      body: { mode: 'migration' },
    })
    expect(check.status, check.error).toBe(200)
    const checked = await until(
      booted,
      async () =>
        job((await call('readTransferJob', 'GET /admin/transfer/jobs/:id', { headers, params: { id: jobId } })).result),
      ['checked', 'failed'],
    )
    expect(checked.phase).toBe('checked')
    expect(JSON.stringify(checked.summary)).toContain('unchanged')
  }, 60_000)

  it('exports, imports and deletes many entries of a collection with an underscore in its name', async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, {
      features: ['eventsQueue', 'transfer'],
      collections: {
        case_studies: { kind: 'multi', fields: { title: { type: 'text', required: true } } },
        site_facts: { kind: 'single', fields: { motto: { type: 'text' } } },
      },
    })
    const booted = preset
    const { call } = booted
    const headers = await booted.login('admin', ADMIN_PASSWORD)
    const entry = async (id: string) =>
      boundaryCast<{ id: string; title: string; updatedAt: number } | undefined>(
        (await call('readAnyCase_studies', 'GET /admin/case_studies/:id', { headers, params: { id } })).result,
        'host',
      )
    const create = async (title: string) => {
      const created = await call('createCase_studies', 'POST /case_studies', { headers, body: { title } })
      expect(created.status, created.error).toBe(200)
      return boundaryCast<{ id: string }>(created.result, 'host').id
    }
    const changed = await create('As exported')
    const removed = await create('Deleted since')
    const setMotto = async (motto: string, version: number) => {
      const saved = await call('setSite_facts', 'PUT /site_facts', {
        headers,
        query: { expectedUpdatedAt: String(version) },
        body: { motto },
      })
      expect(saved.status, saved.error).toBe(200)
      return boundaryCast<{ updatedAt: number }>(saved.result, 'host').updatedAt
    }
    const version = await setMotto('As exported', 0)

    const started = await call('startTransferExport', 'POST /admin/transfer/exports', {
      headers,
      body: { content: ['case_studies', 'site_facts'] },
    })
    expect(started.status, started.error).toBe(200)
    const exportId = job(started.result).id
    expect(
      await until(
        booted,
        async () =>
          job(
            (await call('readTransferExport', 'GET /admin/transfer/exports/:id', { headers, params: { id: exportId } }))
              .result,
          ),
        ['finished', 'failed'],
      ),
    ).toMatchObject({ phase: 'finished', parts: 1 })
    const part = await call('downloadTransferExport', 'GET /admin/transfer/exports/:id/parts', {
      headers,
      params: { id: exportId },
      payload: { part: 0 },
      query: { part: '0' },
    })
    if (!isBinaryResult(part.result)) throw new Error('expected the export part as a binary answer')
    const file = part.result.data

    const update = await call('updateCase_studies', 'PATCH /case_studies/:id', {
      headers,
      params: { id: changed },
      query: { expectedUpdatedAt: String((await entry(changed))?.updatedAt) },
      body: { title: 'Changed since' },
    })
    expect(update.status, update.error).toBe(200)
    expect(
      (await call('deleteCase_studies', 'DELETE /case_studies/:id', { headers, params: { id: removed } })).status,
    ).toBe(200)
    await setMotto('Changed since', version)

    const { id: jobId } = job(
      (
        await call('createTransferUpload', 'POST /admin/transfer/uploads', {
          headers,
          body: { size: file.length, sha256: createHash('sha256').update(file).digest('hex') },
        })
      ).result,
    )
    const sent = await call('uploadTransferPart', 'POST /admin/transfer/uploads/:id/parts', {
      headers,
      params: { id: jobId },
      payload: { part: '0' },
      body: { part: '0' },
      files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: file }],
    })
    expect(sent.status, sent.error).toBe(200)
    const read = async () =>
      job((await call('readTransferJob', 'GET /admin/transfer/jobs/:id', { headers, params: { id: jobId } })).result)
    expect(
      (await call('stageTransfer', 'POST /admin/transfer/jobs/:id/stage', { headers, params: { id: jobId } })).status,
    ).toBe(200)
    expect(
      (
        await call('checkTransferJob', 'POST /admin/transfer/jobs/:id/check', {
          headers,
          params: { id: jobId },
          body: { mode: 'migration' },
        })
      ).status,
    ).toBe(200)
    expect((await until(booted, read, ['checked', 'failed'])).phase).toBe('checked')
    const confirmed = await call('confirmTransferJob', 'POST /admin/transfer/jobs/:id/confirm', {
      headers,
      params: { id: jobId },
      body: { conflictMode: 'overwrite' },
    })
    expect(confirmed.status, confirmed.error).toBe(200)
    expect((await until(booted, read, ['finished', 'failed'])).phase).toBe('finished')
    expect(await entry(changed)).toMatchObject({ title: 'As exported' })
    expect(await entry(removed)).toMatchObject({ title: 'Deleted since' })
    expect((await call('getSite_facts', 'GET /site_facts', { headers })).result).toMatchObject({ motto: 'As exported' })

    const entries = (await Promise.all([changed, removed].map(entry))).flatMap((found) =>
      found === undefined ? [] : [{ id: found.id, updatedAt: found.updatedAt }],
    )
    const bulk = await call('startBulkCase_studiesDelete', 'POST /admin/case_studies/bulk/delete', {
      headers,
      body: { requestKey: 'clear', selection: { kind: 'entries', entries } },
    })
    expect(bulk.status, bulk.error).toBe(200)
    const { id } = job(bulk.result)
    await vi.waitFor(
      async () =>
        expect(
          (await call('readBulkJob', 'GET /admin/bulk-jobs/:id', { headers, params: { id } })).result,
        ).toMatchObject({ state: 'finished', done: 2 }),
      { timeout: 20_000 },
    )
  }, 60_000)

  it('lets an export leave the hidden blocks out of a block collection and refuses the choice for a collection without blocks', async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer'] })
    const headers = await preset.login('admin', ADMIN_PASSWORD)
    const refused = await preset.call('startTransferExport', 'POST /admin/transfer/exports', {
      headers,
      body: { content: ['settings'], omitHiddenBlocks: true },
    })
    expect(refused.status).toBe(400)
    expect(refused.error).toContain('block fields')
    const started = await preset.call('startTransferExport', 'POST /admin/transfer/exports', {
      headers,
      body: { content: ['pages'], omitHiddenBlocks: true },
    })
    expect(started.status, started.error).toBe(200)
  }, 60_000)

  it('answers the report of an export only to the user who started it, with the reason the admin words', async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer'] })
    const { call } = preset
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    expect(
      (
        await call('createUser', 'POST /users', {
          headers: admin,
          body: { username: 'second', password: 'correct horse battery', roles: ['admin'] },
        })
      ).status,
    ).toBe(200)
    const second = await preset.login('second', 'correct horse battery')
    const id = job(
      (
        await call('startTransferExport', 'POST /admin/transfer/exports', {
          headers: admin,
          body: { content: ['pages'] },
        })
      ).result,
    ).id

    const refused = await call('readTransferExportReport', 'GET /admin/transfer/exports/:id/report', {
      headers: second,
      params: { id },
    })
    expect([refused.status, refused.details]).toEqual([403, expect.objectContaining({ reason: 'creator' })])
    expect(
      (
        await call('readTransferExportReport', 'GET /admin/transfer/exports/:id/report', {
          headers: admin,
          params: { id },
        })
      ).status,
    ).toBe(200)
  })

  it('answers an import route for an export job and an export route for an import job as for an unknown id', async () => {
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer'] })
    const { call } = preset
    const headers = await preset.login('admin', ADMIN_PASSWORD)
    const exportId = job(
      (await call('startTransferExport', 'POST /admin/transfer/exports', { headers, body: { content: ['pages'] } }))
        .result,
    ).id
    const importId = job(
      (
        await call('createTransferUpload', 'POST /admin/transfer/uploads', {
          headers,
          body: { size: 10, sha256: '0'.repeat(64) },
        })
      ).result,
    ).id

    expect(
      (await call('readTransferJob', 'GET /admin/transfer/jobs/:id', { headers, params: { id: exportId } })).status,
    ).toBe(404)
    expect(
      (await call('readTransferReport', 'GET /admin/transfer/jobs/:id/report', { headers, params: { id: exportId } }))
        .status,
    ).toBe(404)
    expect(
      (await call('cancelTransferJob', 'POST /admin/transfer/jobs/:id/cancel', { headers, params: { id: exportId } }))
        .status,
    ).toBe(404)
    expect(
      (await call('readTransferExport', 'GET /admin/transfer/exports/:id', { headers, params: { id: importId } }))
        .status,
    ).toBe(404)
    expect(
      (
        await call('cancelTransferExport', 'POST /admin/transfer/exports/:id/cancel', {
          headers,
          params: { id: importId },
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await call('readTransferExportReport', 'GET /admin/transfer/exports/:id/report', {
          headers,
          params: { id: importId },
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await call('readTransferExportReport', 'GET /admin/transfer/exports/:id/report', {
          headers,
          params: { id: exportId },
        })
      ).status,
    ).toBe(200)

    expect(
      job(
        (await call('readTransferExport', 'GET /admin/transfer/exports/:id', { headers, params: { id: exportId } }))
          .result,
      ).phase,
    ).not.toBe('cancelled')
    expect(
      job((await call('readTransferJob', 'GET /admin/transfer/jobs/:id', { headers, params: { id: importId } })).result)
        .phase,
    ).toBe('uploading')
  }, 60_000)

  it('records who started, confirmed and cancelled a transfer in the audit trail', async () => {
    const audited: { event: unknown; identityId: unknown; params: unknown }[] = []
    const logger = {
      step: () => {},
      warn: (m: string, d?: unknown) => {
        console.log('WARN', m, JSON.stringify(d))
      },
      error: (m: string, d?: unknown) => {
        console.log('ERR', m, JSON.stringify(d))
      },
      info: (message: string, data?: Record<string, unknown>) => {
        if (message === 'audit' && data !== undefined)
          audited.push({ event: data.event, identityId: data.identityId, params: data.params })
      },
    }
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer'], logger })
    const booted = preset
    const headers = await booted.login('admin', ADMIN_PASSWORD)
    const me = boundaryCast<{ id: string }>((await booted.call('me', 'GET /me', { headers })).result, 'host')
    const started = await booted.call('startTransferExport', 'POST /admin/transfer/exports', {
      headers,
      body: { content: ['pages'] },
    })
    const exportId = job(started.result).id
    const cancelled = await booted.call('cancelTransferExport', 'POST /admin/transfer/exports/:id/cancel', {
      headers,
      params: { id: exportId },
    })
    expect(cancelled.status, cancelled.error).toBe(200)
    const deadline = Date.now() + 10_000
    while (
      audited.filter((entry) => typeof entry.event === 'string' && entry.event.startsWith('transfer.')).length < 2 &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    expect(audited.filter((entry) => typeof entry.event === 'string' && entry.event.startsWith('transfer.'))).toEqual([
      { event: 'transfer.started', identityId: me.id, params: { id: exportId } },
      { event: 'transfer.cancelled', identityId: me.id, params: { id: exportId } },
    ])
  }, 60_000)

  it('keeps the transfer routes to holders of the transfer permissions', async () => {
    preset = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'], editor: ['pages.*'] }, anonymous: ['media.read'] },
      { features: ['eventsQueue', 'transfer'] },
    )
    const admin = await preset.login('admin', ADMIN_PASSWORD)
    const created = await preset.call('createUser', 'POST /users', {
      headers: admin,
      body: { username: 'editor', password: 'correct horse battery', roles: ['editor'] },
    })
    expect(created.status).toBe(200)
    const editor = await preset.login('editor', 'correct horse battery')
    expect(
      (
        await preset.call('startTransferExport', 'POST /admin/transfer/exports', {
          headers: editor,
          body: { content: ['pages'] },
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await preset.call('createTransferUpload', 'POST /admin/transfer/uploads', {
          headers: editor,
          body: { size: 1, sha256: '0'.repeat(64) },
        })
      ).status,
    ).toBe(403)
  }, 60_000)
})
