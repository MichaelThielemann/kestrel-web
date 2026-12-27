import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { blankPng } from '../../../e2e/support/png'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { Feature } from '#kestrel/pipelines'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'

interface Failure {
  id: string
  code: string
  details?: Record<string, unknown>
  written?: boolean
  writtenUnknown?: boolean
}

interface Job {
  id: string
  collection: string
  state: string
  done: number
  failed: number
  failures: { items: Failure[] }
}

interface StoredFile {
  id: string
  folder: string
  updatedAt: number
}

type Headers = Record<string, string>

const EDITOR_PASSWORD = "an editor's password"
const ROLES = {
  roles: { admin: ['*'], archivist: ['media.*'], writer: ['pages.*', 'media.write'] },
  anonymous: ['media.read'],
}
const DELIVERIES: [string, Feature[]][] = [
  ['the event queue', ['eventsQueue']],
  ['direct events', []],
]

function valueOf<T>(result: unknown): T {
  return boundaryCast<T>(result, 'host')
}

describe('the bulk feature and files', () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let audited: { event: unknown; identityId: unknown }[]

  const booted = async (options: BootOptions): Promise<BootedPreset> => {
    const logger = {
      step: () => {},
      warn: () => {},
      error: () => {},
      info: (message: string, data?: Record<string, unknown>) => {
        if (message === 'audit' && data !== undefined) audited.push({ event: data.event, identityId: data.identityId })
      },
    }
    preset = await bootPlaygroundPreset(appRoot, ROLES, { audit: { recordChanges: true }, logger, ...options })
    return preset
  }

  const answered = async <T>(run: ReturnType<BootedPreset['call']>): Promise<T> => {
    const { status, error, result } = await run
    expect(status, error).toBe(200)
    return valueOf<T>(result)
  }

  const account = async (
    { call, login }: BootedPreset,
    admin: Headers,
    role: string,
  ): Promise<{ id: string; headers: Headers }> => {
    const { id } = await answered<{ id: string }>(
      call('createUser', 'POST /users', {
        headers: admin,
        body: { username: role, password: EDITOR_PASSWORD, roles: [role] },
      }),
    )
    return { id, headers: await login(role, EDITOR_PASSWORD) }
  }

  const upload = async (
    { kestrel }: BootedPreset,
    headers: Headers,
    filename: string,
    size: number,
  ): Promise<StoredFile> =>
    answered<StoredFile>(
      kestrel.run('uploadMedia', {
        trigger: { kind: 'http', name: 'POST /media' },
        headers,
        files: [{ field: 'file', filename, contentType: 'image/png', data: new Uint8Array(blankPng(size, size)) }],
      }),
    )

  const start = (
    { call }: BootedPreset,
    headers: Headers,
    action: 'move' | 'delete',
    entries: readonly { id: string; updatedAt?: number }[],
    body?: Record<string, unknown>,
  ) =>
    call(action === 'move' ? 'startBulkMediaMove' : 'startBulkMediaDelete', `POST /admin/media/bulk/${action}`, {
      headers,
      body: {
        requestKey: `${action}-${entries[0]?.id ?? ''}`,
        selection: { kind: 'entries', entries },
        ...(body === undefined ? {} : { body }),
      },
    })

  const ended = async ({ call }: BootedPreset, headers: Headers, id: string): Promise<Job> => {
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

  const versions = (files: readonly StoredFile[]) => files.map(({ id, updatedAt }) => ({ id, updatedAt }))

  beforeEach(() => {
    audited = []
    appRoot = tempDir('kestrel-web-bulk-media-')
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
    'moves files into a folder, names the one whose name is taken there and goes on, with %s',
    async (_label, features) => {
      const instance = await booted({ features })
      const admin = await instance.login('admin', ADMIN_PASSWORD)
      const { headers } = await account(instance, admin, 'writer')
      const holder = await upload(instance, headers, 'one.png', 4)
      await answered(
        instance.call('updateMedia', 'PATCH /media/:id', {
          headers,
          params: { id: holder.id },
          body: { folder: 'brochures' },
        }),
      )
      const files = [await upload(instance, headers, 'one.png', 5), await upload(instance, headers, 'two.png', 6)]

      const { id } = await answered<Job>(start(instance, headers, 'move', versions(files), { folder: 'brochures' }))
      const job = await ended(instance, headers, id)

      expect(job).toMatchObject({ collection: 'media', done: 1, failed: 1 })
      expect(job.failures.items).toMatchObject([
        { id: files[0]?.id, code: 'CONFLICT', details: { reason: 'name-taken' } },
      ])
      const folders = await Promise.all(
        files.map(
          async (file) =>
            (
              await answered<StoredFile>(
                instance.call('getMedia', 'GET /media/:id', { headers, params: { id: file.id } }),
              )
            ).folder,
        ),
      )
      expect(folders).toEqual(['', 'brochures'])
      expect((await start(instance, headers, 'delete', files)).status).toBe(403)
    },
    60_000,
  )

  it.each(DELIVERIES)(
    'deletes files from the trash for good, once each and with one audit entry, and leaves one alone that was restored, with %s',
    async (_label, features) => {
      const instance = await booted({ features })
      const admin = await instance.login('admin', ADMIN_PASSWORD)
      const { id: userId, headers } = await account(instance, admin, 'archivist')
      const files: StoredFile[] = []
      for (const [index, name] of ['one.png', 'two.png', 'three.png'].entries())
        files.push(await upload(instance, headers, name, index + 4))
      const ids = files.map((file) => file.id)
      await answered(instance.call('trashMedia', 'POST /media/trash', { headers, body: { ids } }))
      await answered(instance.call('restoreMedia', 'POST /media/trash/restore', { headers, body: { ids: [ids[1]] } }))
      const deletions = () => audited.filter(({ event }) => event === 'media.deleted')

      const { id } = await answered<Job>(
        start(
          instance,
          headers,
          'delete',
          ids.map((file) => ({ id: file })),
        ),
      )
      const job = await ended(instance, headers, id)

      expect(job).toMatchObject({ collection: 'media', done: 2, failed: 1 })
      expect(job.failures.items).toMatchObject([{ id: ids[1], code: 'CONFLICT', details: { reason: 'not-trashed' } }])
      expect(
        (await instance.call('getMedia', 'GET /media/:id', { headers, params: { id: ids[1] ?? '' } })).status,
      ).toBe(200)
      expect(await answered(instance.call('listMediaTrash', 'GET /media/trash', { headers }))).toMatchObject({
        items: [],
        total: 0,
      })
      await vi.waitFor(() => expect(deletions()).toHaveLength(2), { timeout: 10_000 })
      expect(deletions()).toEqual([
        { event: 'media.deleted', identityId: userId },
        { event: 'media.deleted', identityId: userId },
      ])
    },
    60_000,
  )
})
