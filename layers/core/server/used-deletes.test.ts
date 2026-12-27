import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { blankPng } from '../../../e2e/support/png'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './__fixtures__/boot-preset'
import { versionIn } from './__fixtures__/versioned'

type Values = Record<string, unknown>

interface Broken {
  fromId: string
  field: string
  toTarget: string
  toId: string
}

interface TrashEntry {
  id: string
  documentId: string
  kind: string
  locale: string | null
}

describe('deleting what other entries use', () => {
  let appRoot = ''
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}
  let made = 0

  const run = async (
    pipeline: string,
    input: { params?: Record<string, string>; query?: Values; body?: Values } = {},
  ) => {
    const answer = await preset!.call(pipeline, pipeline, {
      headers,
      ...input,
      query: { locale: 'de', ...input.query },
    })
    return {
      status: answer.status,
      code: answer.code,
      error: answer.error,
      details: boundaryCast<Values>(answer.details ?? {}, 'host'),
      result: boundaryCast<Values>(answer.result ?? {}, 'host'),
    }
  }
  const done = async (pipeline: string, input: Parameters<typeof run>[1] = {}): Promise<Values> => {
    const { status, error, result } = await run(pipeline, input)
    expect(status, `${pipeline}: ${error ?? ''}`).toBe(200)
    return result
  }
  const page = async (values: Values = {}): Promise<string> => {
    made += 1
    return String(
      (
        await done('createPage', {
          body: { locale: 'de', slug: `page-${made}`, title: `Page ${made}`, status: 'draft', ...values },
        })
      ).id,
    )
  }
  const versionOf = async (id: string, locale = 'de'): Promise<Values> => ({
    locale,
    expectedUpdatedAt: versionIn(await run('readAnyPage', { params: { id }, query: { locale } })),
  })
  const save = async (id: string, values: Values, locale = 'de') =>
    run('updatePage', { params: { id }, query: await versionOf(id, locale), body: { locale, ...values } })
  const photo = async (size: number): Promise<string> => {
    const { status, error, result } = await preset!.kestrel.run('uploadMedia', {
      trigger: { kind: 'http', name: 'POST /media' },
      headers,
      files: [
        {
          field: 'file',
          filename: `picture-${size}.png`,
          contentType: 'image/png',
          data: new Uint8Array(blankPng(size, size)),
        },
      ],
    })
    expect(status, error).toBe(200)
    return boundaryCast<{ id: string }>(result, 'host').id
  }
  const brokenTo = async (id: string): Promise<{ from: string; field: string }[]> => {
    const rows = boundaryCast<Broken[]>(await done('brokenReferences'), 'host')
    return rows.filter((row) => row.toId === id).map(({ fromId, field }) => ({ from: fromId, field }))
  }
  const trashed = async (id: string): Promise<TrashEntry[]> =>
    boundaryCast<{ items: TrashEntry[] }>(
      await done('listPagesTrash', { query: { pageSize: '100' } }),
      'host',
    ).items.filter((entry) => entry.documentId === id)

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-used-deletes-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    preset = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      { logger: silentLogger, workingCopy: true },
    )
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }, 60_000)

  afterAll(async () => {
    await preset?.kestrel.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('lists a file in the trash as broken at once, keeps the entry that uses it editable, and heals it on a restore', async () => {
    const cover = await photo(4)
    const holder = await page({ shareImage: cover })
    await done('trashMedia', { body: { ids: [cover] } })
    expect(await brokenTo(cover)).toEqual([{ from: holder, field: 'shareImage' }])
    expect(await save(holder, { title: 'Renamed', shareImage: cover })).toMatchObject({
      status: 200,
      result: { shareImage: cover },
    })
    await done('restoreMedia', { body: { ids: [cover] } })
    expect(await brokenTo(cover)).toEqual([])
  })

  it('leaves a used file in the trash when somebody empties it, and deletes it once the number of users is agreed', async () => {
    const [used, free] = [await photo(5), await photo(6)]
    const holder = await page({ shareImage: used })
    await done('trashMedia', { body: { ids: [used, free] } })
    expect((await done('emptyMediaTrash')).skipped).toContainEqual({ id: used, reason: 'referenced', total: 1 })
    expect(await done('purgeMedia', { body: { ids: [used], breakReferences: { [used]: 0 } } })).toMatchObject({
      skipped: [{ id: used, total: 1 }],
    })
    await done('purgeMedia', { body: { ids: [used], breakReferences: { [used]: 1 } } })
    expect(await brokenTo(used)).toEqual([{ from: holder, field: 'shareImage' }])
  })

  it('names the languages that stay in the trash and the files a restored page misses', async () => {
    const [kept, gone] = [await photo(7), await photo(8)]
    const id = await page({ shareImage: kept })
    expect((await save(id, { slug: 'english', title: 'English', status: 'draft' }, 'en')).status).toBe(200)
    await done('deletePage', { params: { id }, query: { ...(await versionOf(id)) } })
    await done('trashMedia', { body: { ids: [kept, gone] } })
    const entries = await trashed(id)
    const document = entries.find((entry) => entry.kind === 'document')!
    const restored = await done('restorePageFromTrash', { params: { entry: document.id } })
    expect(restored).toMatchObject({
      id,
      _missingReferences: { references: [{ field: 'shareImage', to: 'media', id: kept, inTrash: true }], total: 1 },
    })
    const left = await trashed(id)
    expect(left.map(({ kind, locale }) => ({ kind, locale }))).toEqual([{ kind: 'translation', locale: 'en' }])
    expect(restored._translationsInTrash).toEqual([expect.objectContaining({ id: left[0]?.id, locale: 'en' })])
  })

  it('deletes a page with subpages once it is agreed, marks them as having lost their address, and gives it back on a restore', async () => {
    const parent = await page({ slug: 'harbour', status: 'published' })
    const child = await page({ slug: 'boats', parent })
    const refused = await run('deletePage', { params: { id: parent }, query: await versionOf(parent) })
    expect(refused.status).toBe(409)
    await done('deletePage', {
      params: { id: parent },
      query: { ...(await versionOf(parent)), breakReferences: '1', breakAddresses: '1' },
    })
    const node = async () => boundaryCast<Values[]>(await done('pageTree'), 'host').find((entry) => entry.id === child)
    expect(await node()).toMatchObject({ missingAbove: { type: 'pages', id: parent } })
    expect((await save(child, { title: 'Boats and ships' })).status).toBe(200)
    await done('restorePageFromTrash', {
      params: { entry: (await trashed(parent))[0]!.id },
      query: { confirmed: 'true' },
    })
    expect((await node())?.missingAbove).toBeFalsy()
  })

  it('restores an older version under a page that is gone, without an address and marked', async () => {
    const [first, second] = [await page({ slug: 'north' }), await page({ slug: 'south' })]
    const id = await page({ slug: 'quay', parent: first })
    expect((await save(id, { parent: second })).status).toBe(200)
    await done('deletePage', { params: { id: first }, query: await versionOf(first) })
    const versions = boundaryCast<{ items: { id: string }[] }>(
      await done('pageRevisions', { params: { id } }),
      'host',
    ).items
    const restored = await run('restorePageRevision', {
      params: { id, revisionId: versions.at(-1)!.id },
      query: await versionOf(id),
    })
    expect(restored, restored.error).toMatchObject({ status: 200, result: { parent: first } })
    expect(await done('readAnyPage', { params: { id } })).toMatchObject({ _missingAbove: { type: 'pages', id: first } })
  })

  it('refuses a duplicate that carries a relation to something deleted and names the field, and takes it without that field', async () => {
    const cover = await photo(9)
    const source = await page({ shareImage: cover })
    await done('trashMedia', { body: { ids: [cover] } })
    await done('purgeMedia', { body: { ids: [cover], breakReferences: { [cover]: 1 } } })
    const copy = { locale: 'de', slug: 'copy', title: 'Copy', status: 'draft' }
    expect(await run('createPage', { body: { ...copy, shareImage: cover } })).toMatchObject({
      status: 400,
      code: 'DANGLING_REF',
      details: { fields: [{ field: 'shareImage' }] },
    })
    expect((await run('createPage', { body: { ...copy, shareImage: null } })).status).toBe(200)
    expect(
      (await save(source, { shareImage: cover, slug: 'english-copy', title: 'In English', status: 'draft' }, 'en'))
        .status,
    ).toBe(200)
  })

  it('applies a working copy that keeps a relation of the live page to something deleted, and names the field of one it brings anew', async () => {
    const [held, other] = [await photo(10), await photo(11)]
    const id = await page({ status: 'published', shareImage: held })
    const saveCopy = async (values: Values) =>
      run('savePageWorkingCopy', { params: { id }, query: await versionOf(id), body: { locale: 'de', ...values } })
    const apply = async () =>
      run('applyPageWorkingCopy', {
        params: { id },
        query: { expectedUpdatedAt: versionIn(await run('pageWorkingCopy', { params: { id } })) },
      })
    expect((await saveCopy({ title: 'Next', shareImage: held })).status).toBe(200)
    await done('trashMedia', { body: { ids: [held, other] } })
    expect(await apply()).toMatchObject({ status: 200, result: { title: 'Next', shareImage: held } })
    expect((await saveCopy({ title: 'After', shareImage: other })).status).toBe(200)
    expect(await apply()).toMatchObject({
      status: 400,
      code: 'DANGLING_REF',
      details: { fields: [{ field: 'shareImage' }] },
    })
  })
})
