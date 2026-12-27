import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { blankPng } from '../../../e2e/support/png'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import type { CollectionUi } from '../collections-ui'
import type { FieldTypes } from '../field-types'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'

type Values = Record<string, unknown>

interface Answer {
  status: number
  code: string | undefined
  error: string | undefined
  details: unknown
  result: Values
}

interface Job {
  state: string
  done: number
  failed: number
  failures: { items: { id: string; code: string }[] }
}

const fieldTypes: FieldTypes = {
  card: {
    storage: 'json',
    schema: {
      type: 'object',
      properties: { cover: { type: 'string', 'x-kestrel-ref': 'media', 'x-kestrel-accept': ['image/*'] } },
    },
  },
  stamp: {
    storage: 'json',
    schema: {
      oneOf: [
        { type: 'object', properties: { type: { const: 'file' }, id: { type: 'string', 'x-kestrel-ref': 'media' } } },
        { type: 'object', properties: { type: { const: 'text' }, id: { type: 'string' } } },
      ],
    },
  },
}

const exhibits: ContentModelType<string> = {
  kind: 'multi',
  fields: {
    name: { type: 'text', required: true },
    cover: { type: 'json' },
    poster: { type: 'json', localized: true },
    gallery: { type: 'json' },
    teaser: { type: 'json' },
    stamp: { type: 'json' },
    card: { type: 'card' },
    sketch: 'json',
    panels: 'json',
    badge: 'card',
  },
}

const shown: CollectionUi['fieldOverrides'] = {
  cover: { type: 'media', options: { accept: 'image' } },
  poster: { type: 'media' },
  gallery: { type: 'media', options: { multiple: true } },
  teaser: { type: 'card' },
  stamp: { type: 'stamp' },
  sketch: { type: 'media' },
  panels: { type: 'repeater', options: { fields: { picture: { type: 'media' } } } },
}

const ROLES = { roles: { admin: ['*'] }, anonymous: ['media.read'] }
const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])

const HOLDING: Record<string, (id: string) => unknown> = {
  cover: (id) => id,
  poster: (id) => id,
  gallery: (id) => [id],
  teaser: (id) => ({ cover: id }),
  stamp: (id) => ({ type: 'file', id }),
  card: (id) => ({ cover: id }),
  sketch: (id) => id,
  panels: (id) => [{ picture: id }],
  badge: (id) => ({ cover: id }),
}

describe('the files that a json field of a collection holds', () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}
  let requests = 0

  const start = async (fieldOverrides: CollectionUi['fieldOverrides'] = shown): Promise<void> => {
    await preset?.kestrel.stop()
    preset = undefined
    preset = await bootPlaygroundPreset(appRoot, ROLES, {
      collections: { exhibits },
      collectionsUi: { exhibits: { label: { singular: 'Exhibit', plural: 'Exhibits' }, fieldOverrides } },
      fieldTypes,
      logger: silentLogger,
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
  const picture = (size: number) => upload(`picture-${size}.png`, 'image/png', new Uint8Array(blankPng(size, size)))
  const paper = () => upload('plan.pdf', 'application/pdf', PDF)

  const create = (values: Values): Promise<Answer> =>
    run('createExhibits', { body: { locale: 'de', name: 'Tide tables', ...values } })
  const created = async (values: Values): Promise<string> => String((await answered(create(values))).id)
  const read = (id: string) => answered(run('readAnyExhibits', { params: { id } }))
  const update = async (id: string, values: Values, query: Values = {}): Promise<Answer> =>
    run('updateExhibits', {
      params: { id },
      query: { expectedUpdatedAt: String((await read(id)).updatedAt), ...query },
      body: { locale: 'de', ...values },
    })
  const referrers = async (id: string): Promise<unknown> =>
    (await answered(run('mediaReferrers', { params: { id } }))).referrers

  const bulkDelete = async (ids: readonly string[]): Promise<Job> => {
    requests += 1
    const { id } = await answered(
      run('startBulkMediaDelete', {
        body: {
          requestKey: `request-${requests}`,
          selection: { kind: 'entries', entries: ids.map((entry) => ({ id: entry })) },
        },
      }),
    )
    return vi.waitFor(
      async () => {
        const job = boundaryCast<Job>(await answered(run('readBulkJob', { params: { id: String(id) } })), 'host')
        expect(job.state).toBe('finished')
        return job
      },
      { timeout: 30_000, interval: 25 },
    )
  }

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-file-references-')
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

  it.each(Object.entries(HOLDING))(
    'refuses to delete a file that only %s holds, and names the entry',
    async (field, holding) => {
      await start()
      const file = await picture(4)
      const id = await created({ [field]: holding(file) })
      expect(await run('deleteMedia', { params: { id: file } })).toMatchObject({
        status: 409,
        error: `media/${file} was not deleted, because 1 document refers to it`,
      })
      expect(await referrers(file)).toEqual([
        { type: 'exhibits', id, fields: [field], via: 'body', locales: field === 'poster' ? ['de'] : [] },
      ])
    },
    60_000,
  )

  it('leaves the files that only such fields hold out of a bulk delete', async () => {
    await start()
    const files: Record<string, string> = {}
    for (const [index, field] of Object.keys(HOLDING).entries()) files[field] = await picture(4 + index)
    const free = await picture(20)
    await created(
      Object.fromEntries(Object.entries(HOLDING).map(([field, holding]) => [field, holding(files[field] ?? '')])),
    )
    const held = Object.values(files)
    await answered(run('trashMedia', { body: { ids: [...held, free] } }))
    const job = await bulkDelete([...held, free])
    expect(job).toMatchObject({ done: 1, failed: held.length })
    expect(job.failures.items.map(({ id, code }) => [id, code]).sort()).toEqual(
      held.map((id) => [id, 'CONFLICT']).sort(),
    )
  }, 60_000)

  it('guards what stored entries hold as soon as the server knows their fields, without a save', async () => {
    await start({})
    const files = [await picture(4), await picture(5), await picture(6)]
    const id = await created({ cover: files[0], poster: files[1], teaser: { cover: files[2] } })
    for (const file of files) expect(await referrers(file)).toEqual([])
    await start()
    for (const file of files) expect(await run('deleteMedia', { params: { id: file } })).toMatchObject({ status: 409 })
    expect(await referrers(files[0] ?? '')).toEqual([
      { type: 'exhibits', id, fields: ['cover'], via: 'body', locales: [] },
    ])
  }, 60_000)

  it('guards the file in a stored value of a kind the type no longer has, and refuses to save it again', async () => {
    await start({})
    const file = await picture(4)
    const stamp = { type: 'picture', id: file }
    const id = await created({ stamp })
    await start()
    expect(await run('deleteMedia', { params: { id: file } })).toMatchObject({ status: 409 })
    expect((await read(id)).stamp).toEqual(stamp)
    await answered(update(id, { name: 'Tides' }))
    expect(await update(id, { stamp })).toMatchObject({ status: 400, code: 'VALIDATION' })
    const replaced = { stamp: { type: 'file', id: file } }
    expect(await update(id, replaced)).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      details: { reason: 'undeclared', total: 1 },
    })
    expect((await read(id)).stamp).toEqual(stamp)
    await answered(update(id, replaced, { dropUndeclared: '1' }))
  }, 60_000)

  it('refuses a file of a type the field does not accept and names the field', async () => {
    await start()
    const id = await paper()
    expect(await create({ cover: id })).toMatchObject({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      details: { refs: [{ field: 'cover', path: [], id, contentType: 'application/pdf', accept: ['image/*'] }] },
    })
    expect(await create({ teaser: { cover: id } })).toMatchObject({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      details: { refs: [{ field: 'teaser', path: ['cover'], id }] },
    })
    await created({ poster: id, gallery: [id] })
  }, 60_000)

  it('refuses a list in a field that takes one file, and takes an emptied field', async () => {
    await start()
    const file = await picture(4)
    const refused = await create({ cover: [file] })
    expect(refused.status).toBe(400)
    expect(refused.error).toContain('cover')
    expect((await read(await created({ cover: null, teaser: null }))).cover).toBeNull()
  }, 60_000)

  it('keeps a stored file of another type until a write carries the field', async () => {
    await start({})
    const file = await paper()
    const id = await created({ cover: file })
    await start()
    await answered(update(id, { name: 'Tides' }))
    expect((await read(id)).cover).toBe(file)
    expect(await update(id, { cover: file })).toMatchObject({ status: 400, code: 'MEDIA_TYPE_NOT_ACCEPTED' })
    await answered(update(id, { cover: await picture(4) }))
  }, 60_000)

  it('saves an entry whose file was deleted and keeps the id', async () => {
    await start({})
    const file = await picture(4)
    const held = { cover: file, teaser: { cover: file } }
    const id = await created(held)
    await answered(run('deleteMedia', { params: { id: file } }))
    await start()
    await answered(update(id, { name: 'Tides', ...held }))
    expect(await read(id)).toMatchObject(held)
  }, 60_000)
})
