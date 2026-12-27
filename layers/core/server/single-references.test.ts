import { createHash } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { isBinaryResult, silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { contentTypes } from '../../../playground/shared/model'
import { blankPng } from '../../../e2e/support/png'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import { blockSchema } from '../block-schema'
import type { CollectionUi } from '../collections-ui'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'
import { versionIn } from './__fixtures__/versioned'

type Values = Record<string, unknown>

interface Answer {
  status: number
  code: string | undefined
  error: string | undefined
  details: unknown
  result: Values
}

interface Single {
  name: string
  set: string
  get: string
  required: Values
}

const SINGLES: Single[] = [
  { name: 'cabinet', set: 'setCabinet', get: 'getCabinet', required: { name: 'Tide tables' } },
  {
    name: 'settings',
    set: 'setSettings',
    get: 'getSettings',
    required: { title: 'Tide tables', mounts: { blog: null } },
  },
]

const references = {
  cover: { type: 'ref', to: 'media' },
  office: { type: 'ref', to: 'offices' },
  panels: { type: 'json' },
} as const
const offices: ContentModelType<string> = { kind: 'multi', fields: { name: { type: 'text', required: true } } }
const cabinet: ContentModelType<string> = {
  kind: 'single',
  fields: { name: { type: 'text', required: true }, ...references },
}
const settings: ContentModelType<string> = {
  ...contentTypes.settings,
  fields: { ...contentTypes.settings.fields, ...references },
}

const picture = { type: 'media', options: { accept: 'image' } }
const fieldOverrides: CollectionUi['fieldOverrides'] = {
  cover: picture,
  panels: { type: 'repeater', options: { fields: { photo: picture } } },
}
const collectionsUi: Record<string, CollectionUi> = {
  offices: { label: { singular: 'Office', plural: 'Offices' } },
  ...Object.fromEntries(SINGLES.map(({ name }) => [name, { label: { singular: name }, fieldOverrides }])),
}

const ROLES = { roles: { admin: ['*'] }, anonymous: ['media.read'] }
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])
const GONE = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

describe('the references of a single collection', () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}

  const start = async (options: BootOptions = {}): Promise<void> => {
    await preset?.kestrel.stop()
    preset = undefined
    preset = await bootPlaygroundPreset(appRoot, ROLES, {
      collections: { offices, cabinet, settings },
      collectionsUi,
      logger: silentLogger,
      ...options,
    })
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }
  const running = (): BootedPreset => {
    if (preset === undefined) throw new Error('expected a booted server')
    return preset
  }

  const run = async (
    pipeline: string,
    input: { params?: Record<string, string>; query?: Values; body?: Values } = {},
  ): Promise<Answer> => {
    const answer = await running().call(pipeline, pipeline, {
      headers,
      ...input,
      query: { locale: 'de', ...input.query },
    })
    return {
      status: answer.status,
      code: answer.code,
      error: answer.error,
      details: answer.details,
      result: boundaryCast<Values>(answer.result ?? {}, 'host'),
    }
  }
  const answered = async (answer: Promise<Answer>): Promise<Values> => {
    const { status, error, result } = await answer
    expect(status, error).toBe(200)
    return result
  }

  const upload = async (filename: string, contentType: string, data: Uint8Array): Promise<string> => {
    const { status, error, result } = await running().kestrel.run('uploadMedia', {
      trigger: { kind: 'http', name: 'POST /media' },
      headers,
      files: [{ field: 'file', filename, contentType, data }],
    })
    expect(status, error).toBe(200)
    return boundaryCast<{ id: string }>(result, 'host').id
  }
  const photo = (size = 4) => upload(`picture-${size}.png`, 'image/png', new Uint8Array(blankPng(size, size)))
  const paper = () => upload('plan.pdf', 'application/pdf', PDF)
  const office = async (): Promise<string> =>
    String((await answered(run('createOffices', { body: { locale: 'de', name: 'Harbour' } }))).id)

  const state = async ({ get }: Single): Promise<Values> => (await run(get)).result
  const set = async (single: Single, values: Values): Promise<Answer> =>
    run(single.set, {
      query: { expectedUpdatedAt: String((await state(single)).updatedAt ?? 0) },
      body: { locale: 'de', ...single.required, ...values },
    })

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-single-references-')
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

  it.each(SINGLES)(
    'refuses a file and an entry that do not exist in $name, and stores nothing',
    async (single) => {
      await start()
      const [cover, held] = [await photo(), await office()]
      await answered(set(single, { cover, office: held }))
      for (const [field, to] of [
        ['cover', 'media'],
        ['office', 'offices'],
      ] as const) {
        expect(await set(single, { cover, office: held, [field]: GONE }), field).toMatchObject({
          status: 400,
          code: 'DANGLING_REF',
          details: { refs: [{ field, to, id: GONE }] },
        })
      }
      expect(await state(single)).toMatchObject({ cover, office: held })
    },
    60_000,
  )

  it.each(SINGLES)(
    'refuses a file of a type the field does not accept in $name, in the field and in a row',
    async (single) => {
      await start()
      const [cover, file] = [await photo(), await paper()]
      await answered(set(single, { cover, panels: [{ photo: cover }] }))
      expect(await set(single, { cover: file })).toMatchObject({
        status: 400,
        code: 'MEDIA_TYPE_NOT_ACCEPTED',
        details: {
          refs: [{ field: 'cover', path: [], id: file, contentType: 'application/pdf', accept: ['image/*'] }],
        },
      })
      expect(await set(single, { cover, panels: [{ photo: file }] })).toMatchObject({
        status: 400,
        code: 'MEDIA_TYPE_NOT_ACCEPTED',
        details: { refs: [{ field: 'panels', path: [0, 'photo'], id: file }] },
      })
      expect(await state(single)).toMatchObject({ cover, panels: [{ photo: cover }] })
    },
    60_000,
  )

  it.each(SINGLES)(
    'keeps a stored reference to nothing in $name through a save, and refuses another one',
    async (single) => {
      const asText = { cover: { type: 'text' }, office: { type: 'text' } } as const
      await start({
        collections: {
          offices,
          cabinet: { ...cabinet, fields: { ...cabinet.fields, ...asText } },
          settings: { ...settings, fields: { ...settings.fields, ...asText } },
        },
      })
      await answered(set(single, { cover: GONE, office: GONE }))
      await start()
      expect(await state(single)).toMatchObject({ cover: GONE, office: GONE })
      await answered(set(single, { cover: GONE, office: GONE }))
      expect(await set(single, { cover: OTHER, office: GONE })).toMatchObject({
        status: 400,
        code: 'DANGLING_REF',
        details: { fields: [{ field: 'cover' }] },
      })
      await answered(set(single, { cover: await photo(), office: null }))
    },
    60_000,
  )

  it.each(SINGLES)(
    'keeps a reference to nothing in a row of $name, as in every collection',
    async (single) => {
      await start()
      await answered(set(single, { panels: [{ photo: GONE }] }))
      expect((await state(single)).panels).toEqual([{ photo: GONE }])
    },
    60_000,
  )

  it.each(SINGLES)(
    'stores nothing in $name when the references cannot be indexed, and keeps the file it held from being deleted',
    async (single) => {
      await start()
      const [held, next] = [await photo(4), await photo(5)]
      await answered(set(single, { cover: held }))
      const db = new DatabaseSync(join(appRoot, 'kestrel.db'))
      db.exec(
        "CREATE TRIGGER no_index BEFORE INSERT ON references_index BEGIN SELECT RAISE(ABORT, 'no space left'); END",
      )
      db.close()
      expect((await set(single, { cover: next })).status).toBe(500)
      expect(await state(single)).toMatchObject({ cover: held })
      expect((await run('deleteMedia', { params: { id: held } })).status).toBe(409)
    },
    60_000,
  )

  describe('in an import', () => {
    const until = async (pipeline: string, id: string, phases: readonly string[]): Promise<Values> => {
      const deadline = Date.now() + 30_000
      for (;;) {
        await running().kestrel.run('advanceTransfers', { trigger: { kind: 'cron', name: 'advanceTransfers' } })
        const current = await answered(run(pipeline, { params: { id } }))
        if (phases.includes(String(current.phase)) || Date.now() > deadline) return current
        await new Promise((done) => setTimeout(done, 50))
      }
    }

    const exported = async (content: readonly string[]): Promise<Uint8Array> => {
      const id = String((await answered(run('startTransferExport', { body: { content } }))).id)
      expect((await until('readTransferExport', id, ['finished', 'failed'])).phase).toBe('finished')
      const part = await running().kestrel.run('downloadTransferExport', {
        trigger: { kind: 'http', name: 'downloadTransferExport' },
        headers,
        params: { id },
        payload: { part: 0 },
        query: { part: '0' },
      })
      if (!isBinaryResult(part.result))
        throw new Error(`expected the export part, got ${part.status} ${part.error ?? ''}`)
      return part.result.data
    }

    const imported = async (file: Uint8Array): Promise<string> => {
      const id = String(
        (
          await answered(
            run('createTransferUpload', {
              body: { size: file.length, sha256: createHash('sha256').update(file).digest('hex') },
            }),
          )
        ).id,
      )
      const sent = await running().kestrel.run('uploadTransferPart', {
        trigger: { kind: 'http', name: 'uploadTransferPart' },
        headers,
        params: { id },
        payload: { part: '0' },
        body: { part: '0' },
        files: [{ field: 'file', filename: 'site.zip', contentType: 'application/zip', data: file }],
      })
      expect(sent.status, sent.error).toBe(200)
      await answered(run('stageTransfer', { params: { id } }))
      await answered(run('checkTransferJob', { params: { id }, body: { mode: 'migration' } }))
      expect((await until('readTransferJob', id, ['checked', 'failed'])).phase).toBe('checked')
      await answered(run('confirmTransferJob', { params: { id }, body: { conflictMode: 'overwrite' } }))
      expect((await until('readTransferJob', id, ['finished', 'failed'])).phase).toBe('finished')
      return JSON.stringify(await answered(run('readTransferReport', { params: { id } })))
    }

    const transfer: BootOptions = { features: ['references', 'eventsQueue', 'transfer'] }

    it.each(SINGLES)(
      'takes $name together with the entry it refers to, and refuses it without',
      async (single) => {
        await start(transfer)
        const held = await office()
        await answered(set(single, { office: held }))
        const [whole, alone] = [await exported(['offices', single.name]), await exported([single.name])]
        await answered(set(single, { office: null }))
        await answered(run('deleteOffices', { params: { id: held } }))

        const report = await imported(alone)
        expect((await state(single)).office ?? null).toBeNull()
        expect(report).toContain(held)

        await imported(whole)
        expect((await state(single)).office).toBe(held)
      },
      120_000,
    )
  })
})

describe('a reference in a single collection', () => {
  let appRoot = ''
  let site: BootedPreset
  let headers: Record<string, string> = {}
  let page = ''

  const read = (pipeline: string, path: string) =>
    site.call(pipeline, `GET ${path}`, { headers, query: { locale: 'de' } })
  const setFooter = async (body: Values) =>
    site.call('setFooter', 'PUT /footer', {
      headers,
      query: { locale: 'de', expectedUpdatedAt: versionIn(await read('getFooter', '/footer')) },
      body,
    })

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-single-references-')
    const schemaFile = join(appRoot, 'pages.body.json')
    writeFileSync(
      schemaFile,
      JSON.stringify(
        blockSchema([{ name: 'note', fields: { text: { type: 'text', required: false, unique: false } } }]),
      ),
    )
    vi.stubEnv('KESTREL_APP_ROOT', appRoot)
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', schemaFile)
    const collections = {
      footer: {
        kind: 'single' as const,
        fields: { title: { type: 'text' as const }, imprint: { type: 'ref' as const, to: 'pages' } },
      },
    }
    site = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      { collections, features: ['eventsQueue', 'transfer'], logger: silentLogger },
    )
    headers = await site.login('admin', ADMIN_PASSWORD)
    const created = await site.call('createPage', 'POST /pages', {
      headers,
      body: { locale: 'de', slug: 'impressum', title: 'Impressum', status: 'draft', body: [] },
    })
    page = boundaryCast<{ id: string }>(created.result, 'host').id
  }, 60_000)
  afterAll(async () => {
    await site.kestrel.stop()
    vi.unstubAllEnvs()
    rmSync(appRoot, { recursive: true, force: true })
  })

  it.each([
    ['is no id', 'no id'],
    ['is the id of no document', GONE],
  ])('refuses a value that %s, naming the field, and stores nothing', async (_case, value) => {
    const refused = await setFooter({ title: 'Fuß', imprint: value })
    expect(refused).toMatchObject({ status: 400, code: 'DANGLING_REF', details: { fields: [{ field: 'imprint' }] } })
    expect((await read('getFooter', '/footer')).result).not.toMatchObject({ title: 'Fuß' })
  })

  it('takes the id of a document and an empty field', async () => {
    for (const imprint of [page, null]) {
      const set = await setFooter({ title: 'Fuß', imprint })
      expect(set.status, set.error).toBe(200)
      expect((await read('getFooter', '/footer')).result).toMatchObject({ title: 'Fuß', imprint })
    }
  })

  it('checks them in the import of a transfer file too', () => {
    const steps = site.kestrel.describe().pipelines.find((pipeline) => pipeline.name === 'importSetFooter')?.steps ?? []
    expect(JSON.stringify(steps)).toContain('"references.check:footer?origin=import"')
  })

  it('starts without a warning about a save that does not check its references', () => {
    expect(
      site.kestrel.warnings.filter(
        (warning) => 'check' in warning && warning.check === 'write-without-reference-check',
      ),
    ).toEqual([])
  })
})
