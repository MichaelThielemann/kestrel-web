import { createHash } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isBinaryResult } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { blockSchema } from '../block-schema'
import type { SerializedBlock, SerializedField } from '../app/types/kestrel'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const text: SerializedField = { type: 'text', required: true, unique: false }
const before: SerializedBlock = { name: 'news', fields: { heading: text } }
const after: SerializedBlock = {
  name: 'news',
  fields: {
    ...before.fields,
    dated: { type: 'boolean', required: true, unique: false, default: true },
    layout: { ...text, default: 'wide' },
  },
}

const asRecord = (value: unknown): Record<string, unknown> => boundaryCast<Record<string, unknown>>(value, 'host')
const body = (props: Record<string, unknown> = {}): unknown[] => [
  { id: 'b1', type: 'news', props: { heading: 'Harbour', ...props } },
]

describe('a page stored before its block got required props with a default', () => {
  let appRoot = ''
  let preset: BootedPreset
  let headers: Record<string, string>

  async function start(block: SerializedBlock): Promise<void> {
    writeFileSync(join(appRoot, 'pages.body.json'), JSON.stringify(blockSchema([block])))
    preset = await bootPlaygroundPreset(appRoot, undefined, { features: ['eventsQueue', 'transfer', 'workflow'] })
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }

  async function call(
    pipeline: string,
    trigger: string,
    input: Record<string, unknown> = {},
  ): ReturnType<BootedPreset['call']> {
    return preset.call(pipeline, trigger, { headers, ...input })
  }

  async function createPage(slug: string): Promise<string> {
    const created = await call('createPage', 'POST /pages', {
      body: { locale: 'de', title: 'Harbour', slug, status: 'draft', body: body() },
    })
    expect(created.status, created.error).toBe(200)
    return String(asRecord(created.result).id)
  }

  async function current(id: string): Promise<Record<string, unknown>> {
    return asRecord(
      (await call('readAnyPage', 'GET /admin/pages/:id', { params: { id }, query: { locale: 'de' } })).result,
    )
  }

  async function update(id: string, body: Record<string, unknown>): ReturnType<BootedPreset['call']> {
    return call('updatePage', 'PATCH /pages/:id', {
      params: { id },
      query: { expectedUpdatedAt: String((await current(id)).updatedAt) },
      body: { locale: 'de', ...body },
    })
  }

  async function finished(pipeline: string, trigger: string, id: string): Promise<Record<string, unknown>> {
    for (let round = 0; round < 600; round++) {
      await preset.kestrel.run('advanceTransfers', { trigger: { kind: 'cron', name: 'advanceTransfers' } })
      const job = asRecord((await call(pipeline, trigger, { params: { id } })).result)
      if (['finished', 'checked', 'failed'].includes(String(job.phase))) return job
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error('expected the transfer to come to an end')
  }

  const ids: Record<'saved' | 'published' | 'imported', string> = { saved: '', published: '', imported: '' }
  let exported = Buffer.alloc(0)

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-block-defaults-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = join(appRoot, 'pages.body.json')
    await start(before)
    for (const name of ['saved', 'published', 'imported'] as const) ids[name] = await createPage(name)
    const started = await call('startTransferExport', 'POST /admin/transfer/exports', {
      body: { content: ['pages'], locales: ['de'] },
    })
    const id = String(asRecord(started.result).id)
    expect((await finished('readTransferExport', 'GET /admin/transfer/exports/:id', id)).phase).toBe('finished')
    const part = await call('downloadTransferExport', 'GET /admin/transfer/exports/:id/parts', {
      params: { id },
      payload: { part: 0 },
      query: { part: '0' },
    })
    if (!isBinaryResult(part.result)) throw new Error('expected the export part as a binary answer')
    exported = Buffer.from(part.result.data)
    await preset.kestrel.stop()
    await start(after)
  }, 90_000)

  afterAll(async () => {
    await preset.kestrel.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('is saved without them', async () => {
    const saved = await update(ids.saved, { title: 'Harbour today', body: body() })
    expect(saved.status, saved.error).toBe(200)
  })

  it('is kept as a draft with one of them emptied, and refused going live that way', async () => {
    const drafted = await update(ids.saved, { body: body({ layout: null }) })
    expect(drafted.status, drafted.error).toBe(200)
    const refused = await call('transitionPagePublish', 'POST /admin/pages/:id/transitions/publish', {
      params: { id: ids.saved },
      query: { locale: 'de', expectedUpdatedAt: String((await current(ids.saved)).updatedAt) },
    })
    expect([refused.status, refused.error]).toEqual([409, expect.stringContaining('required fields are empty')])
  })

  it('is published by the transition the list runs', async () => {
    const published = await call('transitionPagePublish', 'POST /admin/pages/:id/transitions/publish', {
      params: { id: ids.published },
      query: { locale: 'de', expectedUpdatedAt: String((await current(ids.published)).updatedAt) },
      body: {},
    })
    expect(published.status, published.error).toBe(200)
    expect(asRecord(published.result).status).toBe('published')
  })

  it('passes the check of an import', async () => {
    expect((await update(ids.imported, { title: 'Changed since' })).status).toBe(200)
    const upload = await call('createTransferUpload', 'POST /admin/transfer/uploads', {
      body: { size: exported.length, sha256: createHash('sha256').update(exported).digest('hex') },
    })
    const id = String(asRecord(upload.result).id)
    const sent = await call('uploadTransferPart', 'POST /admin/transfer/uploads/:id/parts', {
      params: { id },
      payload: { part: '0' },
      body: { part: '0' },
      files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: exported }],
    })
    expect(sent.status, sent.error).toBe(200)
    expect((await call('stageTransfer', 'POST /admin/transfer/jobs/:id/stage', { params: { id } })).status).toBe(200)
    expect(
      (
        await call('checkTransferJob', 'POST /admin/transfer/jobs/:id/check', {
          params: { id },
          body: { mode: 'migration' },
        })
      ).status,
    ).toBe(200)
    const checked = await finished('readTransferJob', 'GET /admin/transfer/jobs/:id', id)
    const counts = asRecord(asRecord(checked.summary)['content.pages'])
    expect(counts.invalid).toBeUndefined()
    expect(counts.changed).toBeGreaterThan(0)
  })
})
