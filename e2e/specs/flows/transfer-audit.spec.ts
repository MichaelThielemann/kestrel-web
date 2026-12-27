import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Api, idOf, isRecord, until } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const URL = `http://127.0.0.1:${EXTRA_PORTS.transfer}`
const DIR = join(WORK_DIR, 'transfer')
let server: ExtraServer | undefined

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.transfer, DIR, { KESTREL_PLAYGROUND_TRANSFER: '1' })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

function auditEntries(event: string): { identityId: string | null; params: string }[] {
  const db = new DatabaseSync(join(DIR, 'data', 'kestrel.db'), { readOnly: true })
  try {
    return db
      .prepare('SELECT "identityId", "params" FROM "audit_entries" WHERE "event" = ?')
      .all(event)
      .map((row) => ({
        identityId: typeof row.identityId === 'string' ? row.identityId : null,
        params: typeof row.params === 'string' ? row.params : JSON.stringify(row.params),
      }))
  } finally {
    db.close()
  }
}

test('a finished export lands in the audit trail with the user who started it, and the queue keeps no dead event', async () => {
  test.setTimeout(240_000)
  const api = await new Api(URL).login(ADMIN.username, ADMIN.password)
  const me = idOf(await api.call('GET', '/me'))
  const described = await api.call('POST', '/admin/transfer/exports/describe', { users: true })
  expect(described.omittableBlockFields).toEqual({})
  const id = idOf(await api.call('POST', '/admin/transfer/exports', { users: true }))
  const running = await api.call('GET', '/admin/transfer/exports/running')
  const items: unknown[] = Array.isArray(running.items) ? running.items : []
  const listed = items.find((item) => isRecord(item) && item.id === id)
  expect(listed).toMatchObject({ id, kind: 'export', mine: true })
  expect(isRecord(listed) && 'userId' in listed).toBe(false)

  await until(
    'the export finishing',
    async () => (await api.call('GET', `/admin/transfer/exports/${id}`)).phase === 'finished',
    200_000,
  )
  await until(
    'transfer.finished in the audit trail',
    () => auditEntries('transfer.finished').some((entry) => entry.params.includes(id)),
    30_000,
  )
  expect(auditEntries('transfer.finished').find((entry) => entry.params.includes(id))?.identityId).toBe(me)
  const dead = await api.call('GET', '/admin/events/dead')
  expect(Array.isArray(dead.items) ? dead.items : []).toEqual([])
})
