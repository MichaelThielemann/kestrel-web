import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { Api, idOf, isRecord, until } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.workingCopyImport}`
const DIR = join(WORK_DIR, 'working-copy-import')
let server: ExtraServer | undefined

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.workingCopyImport, DIR, {
    KESTREL_PLAYGROUND_TRANSFER: '1',
    KESTREL_PLAYGROUND_WORKING_COPY: '1',
  })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

test('an import that writes over a live and an offline page keeps their working copies', async () => {
  test.setTimeout(480_000)
  const api = await new Api(URL).login(ADMIN.username, ADMIN.password)
  const session = await api.call('POST', '/login', { username: ADMIN.username, password: ADMIN.password })
  const authorization = `Bearer ${String(session.token)}`
  const create = async (slug: string) =>
    idOf(await api.call('POST', '/pages', { locale: 'de', slug, title: 'Aus der Datei', status: 'draft', body: [] }))
  const live = await create('import-live')
  const offline = await create('import-offline')

  const exported = idOf(await api.call('POST', '/admin/transfer/exports', { content: ['pages'] }))
  await until(
    'the export finishing',
    async () => (await api.call('GET', `/admin/transfer/exports/${exported}`)).phase === 'finished',
    100_000,
  )
  const download = await fetch(`${URL}/api/admin/transfer/exports/${exported}/parts?part=0`, {
    headers: { authorization },
  })
  expect(download.status).toBe(200)
  const archive = Buffer.from(await download.arrayBuffer())

  for (const [id, slug, status] of [
    [live, 'import-live', 'published'],
    [offline, 'import-offline', 'draft'],
  ] as const) {
    await api.write('PATCH', `/pages/${id}`, { locale: 'de', title: 'Seitdem geändert', status })
    const version = await api.versionOf(`/admin/pages/${id}?locale=de`)
    await api.call('PUT', `/admin/pages/${id}/working-copy?locale=de&expectedUpdatedAt=${String(version)}`, {
      slug,
      title: 'Aus der Kopie',
      body: [],
    })
  }

  const job = idOf(
    await api.call('POST', '/admin/transfer/uploads', {
      size: archive.byteLength,
      sha256: createHash('sha256').update(archive).digest('hex'),
    }),
  )
  const form = new FormData()
  form.append('file', new Blob([archive]), 'part')
  form.append('part', '0')
  await api.call('POST', `/admin/transfer/uploads/${job}/parts`, undefined, form)
  const phase = async () => (await api.call('GET', `/admin/transfer/jobs/${job}`)).phase
  await api.call('POST', `/admin/transfer/jobs/${job}/stage`)
  await until('the file being staged', async () => (await phase()) === 'staged', 130_000)
  await api.call('POST', `/admin/transfer/jobs/${job}/check`, { mode: 'migration' })
  await until('the check finishing', async () => (await phase()) === 'checked', 130_000)
  await api.call('POST', `/admin/transfer/jobs/${job}/confirm`, { conflictMode: 'overwrite' })
  await until('the import finishing', async () => (await phase()) === 'finished', 200_000)

  for (const id of [live, offline]) {
    expect(await api.call('GET', `/admin/pages/${id}?locale=de`)).toMatchObject({ title: 'Aus der Datei' })
    const copy = await api.raw('GET', `/admin/pages/${id}/working-copy?locale=de`)
    expect(
      isRecord(copy.body) && isRecord(copy.body.snapshot) ? copy.body.snapshot.title : null,
      `the copy of ${id === live ? 'the live' : 'the offline'} page`,
    ).toBe('Aus der Kopie')
  }
})
