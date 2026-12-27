import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { blankPng } from '../../../e2e/support/png'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import type { CollectionUi } from '../collections-ui'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'

type Headers = Record<string, string>
type Row = Record<string, unknown>

interface Stored {
  id: string
  updatedAt: number
}

interface Job {
  id: string
  state: string
  done: number
  failed: number
  failures: { items: { id: string; code: string }[] }
}

interface Referrer {
  type: string
  id: string
  fields: string[]
  locales: string[]
}

const ROLES = { roles: { admin: ['*'] }, anonymous: ['media.read'] }

const exhibits: ContentModelType<string> = {
  kind: 'multi',
  fields: {
    name: { type: 'text', required: true },
    panels: { type: 'json' },
    notes: { type: 'json', localized: true },
  },
}

const rowFields = {
  heading: { type: 'text' },
  picture: { type: 'media', options: { accept: 'image' } },
  files: { type: 'media', options: { multiple: true } },
  office: { type: 'relation', relation: { collection: 'departments' } },
  offices: { type: 'relation', relation: { collection: 'departments', many: true } },
  steps: {
    type: 'repeater',
    options: {
      fields: { icon: { type: 'media' }, office: { type: 'relation', relation: { collection: 'departments' } } },
    },
  },
}

const uiWith = (fields: Record<string, unknown>): Record<string, CollectionUi> => ({
  exhibits: {
    label: { singular: 'Exhibit', plural: 'Exhibits' },
    fieldOverrides: {
      panels: { type: 'repeater', options: { max: 5, fields } },
      notes: { type: 'repeater', options: { fields } },
    },
  },
})

const plainUi: Record<string, CollectionUi> = { exhibits: { label: { singular: 'Exhibit', plural: 'Exhibits' } } }

const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52])

describe("what a row of a collection's repeater refers to", () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let requests = 0

  const booted = async (options: BootOptions = {}): Promise<{ instance: BootedPreset; headers: Headers }> => {
    preset = await bootPlaygroundPreset(appRoot, ROLES, {
      collections: { exhibits },
      collectionsUi: uiWith(rowFields),
      logger: silentLogger,
      ...options,
    })
    return { instance: preset, headers: await preset.login('admin', ADMIN_PASSWORD) }
  }

  const answered = async <T>(run: ReturnType<BootedPreset['call']>): Promise<T> => {
    const { status, error, result } = await run
    expect(status, error).toBe(200)
    return boundaryCast<T>(result, 'host')
  }

  const upload = async (
    { kestrel }: BootedPreset,
    headers: Headers,
    filename: string,
    contentType: string,
    data: Uint8Array,
  ): Promise<string> =>
    (
      await answered<Stored>(
        kestrel.run('uploadMedia', {
          trigger: { kind: 'http', name: 'POST /media' },
          headers,
          files: [{ field: 'file', filename, contentType, data }],
        }),
      )
    ).id
  const picture = (instance: BootedPreset, headers: Headers, size = 4) =>
    upload(instance, headers, `picture-${size}.png`, 'image/png', new Uint8Array(blankPng(size, size)))

  const department = (instance: BootedPreset, headers: Headers, name = 'Archive') =>
    answered<Stored>(instance.call('createDepartments', 'POST /departments', { headers, body: { locale: 'de', name } }))

  const exhibit = async (instance: BootedPreset, headers: Headers, panels: Row[]): Promise<Stored> =>
    answered<Stored>(
      instance.call('createExhibits', 'POST /exhibits', {
        headers,
        body: { locale: 'de', name: 'Tide tables', panels },
      }),
    )

  const referrers = async (
    { call }: BootedPreset,
    headers: Headers,
    target: 'media' | 'departments',
    id: string,
  ): Promise<Referrer[]> =>
    (
      await answered<{ referrers: Referrer[] }>(
        call(target === 'media' ? 'mediaReferrers' : 'departmentsReferrers', `GET /admin/references/to/${target}/:id`, {
          headers,
          params: { id },
        }),
      )
    ).referrers

  const bulkDelete = async (
    { call }: BootedPreset,
    headers: Headers,
    target: 'media' | 'departments',
    entries: readonly { id: string; updatedAt?: number }[],
  ): Promise<Job> => {
    requests += 1
    const pipeline = target === 'media' ? 'startBulkMediaDelete' : 'startBulkDepartmentsDelete'
    const { id } = await answered<Job>(
      call(pipeline, `POST /admin/${target}/bulk/delete`, {
        headers,
        body: { requestKey: `request-${requests}`, selection: { kind: 'entries', entries } },
      }),
    )
    let job: Job | undefined
    await vi.waitFor(
      async () => {
        job = await answered<Job>(call('readBulkJob', 'GET /admin/bulk-jobs/:id', { headers, params: { id } }))
        expect(job.state).toBe('finished')
      },
      { timeout: 30_000, interval: 25 },
    )
    if (job === undefined) throw new Error('expected a job')
    return job
  }

  const change = ({ call }: BootedPreset, headers: Headers, { id, updatedAt }: Stored, body: Record<string, unknown>) =>
    call('updateExhibits', 'PATCH /exhibits/:id', {
      headers,
      params: { id },
      query: { locale: 'de', expectedUpdatedAt: String(updatedAt) },
      body: { locale: 'de', ...body },
    })

  const read = async ({ call }: BootedPreset, headers: Headers, id: string): Promise<Stored & Row> =>
    answered<Stored & Row>(
      call('readAnyExhibits', 'GET /admin/exhibits/:id', { headers, params: { id }, query: { locale: 'de' } }),
    )

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-row-references-')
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

  const refusals = (job: Job): string[][] => job.failures.items.map((failure) => [failure.id, failure.code]).sort()

  it('refuses to delete a file that only a row holds, at any depth, and names the entry', async () => {
    const { instance, headers } = await booted()
    const [single, listed, nested] = [
      await picture(instance, headers, 4),
      await picture(instance, headers, 5),
      await picture(instance, headers, 6),
    ]
    const { id } = await exhibit(instance, headers, [
      { picture: single, files: [listed] },
      { steps: [{ icon: nested }] },
    ])
    for (const file of [single, listed, nested]) {
      const refused = await instance.call('deleteMedia', 'DELETE /media/:id', { headers, params: { id: file } })
      expect([refused.status, refused.error]).toEqual([
        409,
        `media/${file} was not deleted, because 1 document refers to it`,
      ])
      expect(await referrers(instance, headers, 'media', file)).toEqual([
        { type: 'exhibits', id, fields: ['panels'], via: 'body', locales: [] },
      ])
    }
  }, 60_000)

  it('leaves the files that only a row holds out of a bulk delete', async () => {
    const { instance, headers } = await booted()
    const [held, nested, free] = [
      await picture(instance, headers, 4),
      await picture(instance, headers, 5),
      await picture(instance, headers, 6),
    ]
    await exhibit(instance, headers, [{ picture: held }, { steps: [{ icon: nested }] }])
    const ids = [held, nested, free]
    await answered(instance.call('trashMedia', 'POST /media/trash', { headers, body: { ids } }))
    const job = await bulkDelete(
      instance,
      headers,
      'media',
      ids.map((id) => ({ id })),
    )
    expect(job).toMatchObject({ done: 1, failed: 2 })
    expect(refusals(job)).toEqual(
      [
        [held, 'CONFLICT'],
        [nested, 'CONFLICT'],
      ].sort(),
    )
  }, 60_000)

  it('refuses to delete an entry that only a row holds, at any depth, and names the entry that holds it', async () => {
    const { instance, headers } = await booted()
    const [held, listed, nested] = [
      await department(instance, headers),
      await department(instance, headers, 'Cellar'),
      await department(instance, headers, 'Workshop'),
    ]
    const { id } = await exhibit(instance, headers, [
      { office: held.id, offices: [listed.id] },
      { steps: [{ office: nested.id }] },
    ])
    for (const entry of [held, listed, nested]) {
      const refused = await instance.call('deleteDepartments', 'DELETE /departments/:id', {
        headers,
        params: { id: entry.id },
        query: { expectedUpdatedAt: String(entry.updatedAt) },
      })
      expect([refused.status, refused.error]).toEqual([
        409,
        `departments/${entry.id} was not deleted, because 1 document refers to it`,
      ])
      expect(await referrers(instance, headers, 'departments', entry.id)).toEqual([
        { type: 'exhibits', id, fields: ['panels'], via: 'body', locales: [] },
      ])
    }
  }, 60_000)

  it('leaves the entries that only a row holds out of a bulk delete', async () => {
    const { instance, headers } = await booted()
    const [held, nested, free] = [
      await department(instance, headers),
      await department(instance, headers, 'Workshop'),
      await department(instance, headers, 'Cellar'),
    ]
    await exhibit(instance, headers, [{ office: held.id }, { steps: [{ office: nested.id }] }])
    const job = await bulkDelete(
      instance,
      headers,
      'departments',
      [held, nested, free].map(({ id, updatedAt }) => ({ id, updatedAt })),
    )
    expect(job).toMatchObject({ done: 1, failed: 2 })
    expect(refusals(job)).toEqual(
      [
        [held.id, 'CONFLICT'],
        [nested.id, 'CONFLICT'],
      ].sort(),
    )
  }, 60_000)

  it('guards what the rows of stored entries hold as soon as the server knows their fields, without a save', async () => {
    const before = await booted({ collectionsUi: plainUi })
    const file = await picture(before.instance, before.headers)
    const office = await department(before.instance, before.headers)
    const { id } = await answered<Stored>(
      before.instance.call('createExhibits', 'POST /exhibits', {
        headers: before.headers,
        body: {
          locale: 'de',
          name: 'Tide tables',
          panels: [{ picture: file }],
          notes: [{ steps: [{ office: office.id }] }],
        },
      }),
    )
    expect(await referrers(before.instance, before.headers, 'media', file)).toEqual([])
    await before.instance.kestrel.stop()

    const { instance, headers } = await booted()
    expect(await referrers(instance, headers, 'media', file)).toEqual([
      { type: 'exhibits', id, fields: ['panels'], via: 'body', locales: [] },
    ])
    expect(await referrers(instance, headers, 'departments', office.id)).toEqual([
      { type: 'exhibits', id, fields: ['notes'], via: 'body', locales: ['de'] },
    ])
    expect((await instance.call('deleteMedia', 'DELETE /media/:id', { headers, params: { id: file } })).status).toBe(
      409,
    )
    expect(
      (
        await instance.call('deleteDepartments', 'DELETE /departments/:id', {
          headers,
          params: { id: office.id },
          query: { expectedUpdatedAt: String(office.updatedAt) },
        })
      ).status,
    ).toBe(409)
  }, 60_000)

  it("refuses a file of a type the row's field does not accept and names the place", async () => {
    const { instance, headers } = await booted()
    const paper = await upload(instance, headers, 'plan.pdf', 'application/pdf', PDF)
    const refused = await instance.call('createExhibits', 'POST /exhibits', {
      headers,
      body: { locale: 'de', name: 'Tide tables', panels: [{ heading: 'Low tide' }, { picture: paper }] },
    })
    expect(refused).toMatchObject({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
      details: {
        refs: [
          { field: 'panels', path: [1, 'picture'], id: paper, contentType: 'application/pdf', accept: ['image/*'] },
        ],
      },
    })
    await exhibit(instance, headers, [{ files: [paper], steps: [{ icon: paper }] }])
  }, 60_000)

  it('keeps a stored file of another type until a write carries the field', async () => {
    const before = await booted({ collectionsUi: plainUi })
    const paper = await upload(before.instance, before.headers, 'plan.pdf', 'application/pdf', PDF)
    const { id } = await exhibit(before.instance, before.headers, [{ picture: paper }])
    await before.instance.kestrel.stop()

    const { instance, headers } = await booted()
    const stored = await read(instance, headers, id)
    await answered(change(instance, headers, stored, { name: 'Tides' }))
    const renamed = await read(instance, headers, id)
    expect(renamed.panels).toEqual([{ picture: paper }])
    expect(await change(instance, headers, renamed, { name: 'Tide', panels: renamed.panels })).toMatchObject({
      status: 400,
      code: 'MEDIA_TYPE_NOT_ACCEPTED',
    })
    await answered(
      change(instance, headers, renamed, { name: 'Tide', panels: [{ picture: await picture(instance, headers) }] }),
    )
  }, 60_000)

  it('saves a row whose file and entry were deleted and keeps their ids', async () => {
    const before = await booted({ collectionsUi: plainUi })
    const file = await picture(before.instance, before.headers)
    const office = await department(before.instance, before.headers)
    const panels = [{ picture: file, office: office.id }]
    const { id } = await exhibit(before.instance, before.headers, panels)
    await answered(
      before.instance.call('deleteMedia', 'DELETE /media/:id', { headers: before.headers, params: { id: file } }),
    )
    await answered(
      before.instance.call('deleteDepartments', 'DELETE /departments/:id', {
        headers: before.headers,
        params: { id: office.id },
        query: { expectedUpdatedAt: String(office.updatedAt) },
      }),
    )
    await before.instance.kestrel.stop()

    const { instance, headers } = await booted()
    await answered(change(instance, headers, await read(instance, headers, id), { name: 'Tides', panels }))
    expect((await read(instance, headers, id)).panels).toEqual(panels)
  }, 60_000)
})
