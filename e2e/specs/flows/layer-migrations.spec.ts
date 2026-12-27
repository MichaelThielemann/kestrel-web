import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer } from '../../support/extra-server.ts'
import { Api, isRecord } from '../../support/api.ts'
import { expect, test } from '../../support/fixtures.ts'

const DIR = join(WORK_DIR, 'layer-migrations')
const PORT = EXTRA_PORTS.layerMigrations
const MIGRATION = 'kestrel-web.block-time-of-day-pages'
const SLUG = 'layer-migration'
const PERIOD = { from: Date.UTC(2026, 6, 1, 17, 0), to: Date.UTC(2026, 6, 1, 22, 0) }

test.describe.configure({ mode: 'serial' })

function storedBody(): { id: string; body: unknown } {
  const db = new DatabaseSync(join(DIR, 'data', 'kestrel.db'))
  try {
    const row = db.prepare('SELECT id, body__de AS body FROM pages WHERE slug__de = ?').get(SLUG)
    if (!isRecord(row) || typeof row.id !== 'string' || typeof row.body !== 'string')
      throw new Error('the page was not stored')
    return { id: row.id, body: JSON.parse(row.body) }
  } finally {
    db.close()
  }
}

function storeMilliseconds(id: string, milliseconds: number): void {
  const db = new DatabaseSync(join(DIR, 'data', 'kestrel.db'))
  try {
    const body = [{ id: 't1', type: 'event', props: { heading: 'Sommerfest', period: PERIOD, doors: milliseconds } }]
    db.prepare('UPDATE pages SET body__de = ? WHERE id = ?').run(JSON.stringify(body), id)
    db.prepare('DELETE FROM content_migrations').run()
  } finally {
    db.close()
  }
}

test('a production start with a pending migration of the layer refuses to run and names both ways out', async () => {
  const first = await startExtraServer(PORT, DIR)
  try {
    const api = await new Api(`http://127.0.0.1:${PORT}`).login(ADMIN.username, ADMIN.password)
    await api.call('POST', '/pages', {
      locale: 'de',
      slug: SLUG,
      title: 'Migration',
      status: 'published',
      body: [{ id: 't1', type: 'event', props: { heading: 'Sommerfest', period: PERIOD, doors: '09:30' } }],
    })
  } finally {
    await first.stop()
  }

  storeMilliseconds(storedBody().id, Date.UTC(2026, 0, 15, 8, 30))

  await expect(startExtraServer(PORT, DIR, { KESTREL_MIGRATIONS: '' }, { keepData: true })).rejects.toThrow(
    'exited before it was ready',
  )
  const log = readFileSync(join(DIR, 'server.log'), 'utf8')
  expect(log).toContain(MIGRATION)
  expect(log).toContain('KESTREL_MIGRATIONS=apply')
  expect(log).toContain('kestrel update')
  expect(JSON.stringify(storedBody().body)).toContain(String(Date.UTC(2026, 0, 15, 8, 30)))
})

test('a start with KESTREL_MIGRATIONS=apply converts the stored milliseconds to the time of day in the site zone, once', async () => {
  const server = await startExtraServer(PORT, DIR, { KESTREL_MIGRATIONS: 'apply' }, { keepData: true })
  try {
    expect(storedBody().body).toEqual([
      { id: 't1', type: 'event', props: { heading: 'Sommerfest', period: PERIOD, doors: '09:30' } },
    ])
  } finally {
    await server.stop()
  }
  const again = await startExtraServer(PORT, DIR, { KESTREL_MIGRATIONS: 'check' }, { keepData: true })
  await again.stop()
})
