import { createHash } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isBinaryResult } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { blockSchema } from '../block-schema'
import type { SerializedField } from '../app/types/kestrel'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootOptions, type BootedPreset } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const cell = (type: string, extra: Partial<SerializedField> = {}): SerializedField =>
  boundaryCast<SerializedField>({ type, required: true, unique: false, ...extra }, 'ast')

function cells(required: boolean): Record<string, SerializedField> {
  return {
    label: cell('text', { required }),
    kind: cell('text', { required: false }),
    note: cell('text', { required, condition: { field: 'kind', is: 'x' } }),
    parts: cell('repeater', { required: false, options: { fields: { name: cell('text', { required }) } } }),
    period: cell('dateRange', { required }),
  }
}

const period = { from: 1, to: 2 }
const filled = { id: 'kept', label: 'a', period }

interface Answer {
  status: number
  error?: string | undefined
  result: Record<string, unknown>
  details: Record<string, unknown>
}

describe('a required cell of a repeater that shows a field of a declared type', () => {
  let appRoot = ''
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-required-cells-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = resolve(appRoot, 'pages.body.json')
    writeFileSync(resolve(appRoot, 'pages.body.json'), JSON.stringify(blockSchema([{ name: 'teaser', fields: {} }])))
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  async function start(required = true, options: BootOptions = {}): Promise<void> {
    await preset?.kestrel.stop()
    preset = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      {
        ...options,
        fieldTypes: { checklist: { storage: 'json', schema: { type: ['array', 'null'] } } },
        pageFields: { checklist: { type: 'checklist' } },
        pageOverrides: { checklist: { type: 'repeater', options: { fields: cells(required) } } },
      },
    )
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }

  async function run(
    pipeline: string,
    input: { params?: Record<string, string>; query?: Record<string, unknown>; body?: Record<string, unknown> } = {},
  ): Promise<Answer> {
    const answer = await preset!.call(pipeline, pipeline, {
      headers,
      ...input,
      query: { locale: 'de', ...input.query },
    })
    return {
      status: answer.status,
      error: answer.error,
      result: boundaryCast<Record<string, unknown>>(answer.result ?? {}, 'host'),
      details: boundaryCast<Record<string, unknown>>(('details' in answer ? answer.details : undefined) ?? {}, 'host'),
    }
  }

  const create = (checklist: unknown, status = 'published'): Promise<Answer> =>
    run('createPage', { body: { locale: 'de', slug: 'page', title: 'Page', status, body: [], checklist } })

  it.each<[string, Record<string, unknown>, string]>([
    ['a text', { period }, '/checklist/0/label'],
    ['a cell its condition shows', { ...filled, kind: 'x' }, '/checklist/0/note'],
    ['a cell of a nested row', { ...filled, parts: [{}] }, '/checklist/0/parts/0/name'],
    ['a date range with one end', { label: 'a', period: { from: 1, to: null } }, '/checklist/0/period/to'],
  ])(
    'is not saved into a live page empty: %s',
    async (_name, row, gap) => {
      await start()
      const refused = await create([row])
      expect(refused.status, refused.error).toBe(400)
      expect(JSON.stringify(refused.details)).toContain(gap)
      expect((await create([row], 'draft')).status).toBe(200)
    },
    60_000,
  )

  it('lets a filled row through with the members the form does not show', async () => {
    await start()
    const saved = await create([filled])
    expect(saved.status, saved.error).toBe(200)
    expect(saved.result.checklist).toEqual([filled])
  }, 60_000)

  async function job(pipeline: string, input: Parameters<typeof run>[1] = {}): Promise<Record<string, unknown>> {
    const answer = await run(pipeline, input)
    expect(answer.status, answer.error).toBe(200)
    return answer.result
  }

  async function until(pipeline: string, id: string, phases: readonly string[]): Promise<Record<string, unknown>> {
    const deadline = Date.now() + 30_000
    for (;;) {
      await preset!.kestrel.run('advanceTransfers', { trigger: { kind: 'cron', name: 'advanceTransfers' } })
      const current = await job(pipeline, { params: { id } })
      if (phases.includes(String(current.phase)) || Date.now() > deadline) return current
      await new Promise((done) => setTimeout(done, 50))
    }
  }

  it('is not imported into a live page empty', async () => {
    const transfer: BootOptions = { features: ['eventsQueue', 'transfer'] }
    await start(false, transfer)
    expect((await create([{ id: 'gap', period }])).status).toBe(200)
    const exportId = String((await job('startTransferExport', { body: { content: ['pages'], locales: ['de'] } })).id)
    expect((await until('readTransferExport', exportId, ['finished', 'failed'])).phase).toBe('finished')
    const part = await preset!.kestrel.run('downloadTransferExport', {
      trigger: { kind: 'http', name: 'downloadTransferExport' },
      headers,
      params: { id: exportId },
      payload: { part: 0 },
      query: { part: '0' },
    })
    if (!isBinaryResult(part.result))
      throw new Error(`expected the export part, got ${part.status} ${part.error ?? ''}`)
    const file = part.result.data
    const stored = String(boundaryCast<{ id: string }[]>((await run('listAllPages')).result.items, 'host')[0]?.id)
    await job('deletePage', { params: { id: stored } })

    await start(true, transfer)
    const id = String(
      (
        await job('createTransferUpload', {
          body: { size: file.length, sha256: createHash('sha256').update(file).digest('hex') },
        })
      ).id,
    )
    const sent = await preset!.kestrel.run('uploadTransferPart', {
      trigger: { kind: 'http', name: 'uploadTransferPart' },
      headers,
      params: { id },
      payload: { part: '0' },
      body: { part: '0' },
      files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: file }],
    })
    expect(sent.status, sent.error).toBe(200)
    await job('stageTransfer', { params: { id } })
    await job('checkTransferJob', { params: { id }, body: { mode: 'migration' } })
    expect((await until('readTransferJob', id, ['checked', 'failed'])).phase).toBe('checked')
    await job('confirmTransferJob', { params: { id }, body: { conflictMode: 'skip' } })
    expect((await until('readTransferJob', id, ['finished', 'failed'])).phase).toBe('finished')
    expect(JSON.stringify(await job('readTransferReport', { params: { id } }))).toContain('incomplete')
  }, 120_000)
})
