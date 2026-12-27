import { versionIn } from './__fixtures__/versioned'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const RESTORE = 'POST /admin/pages/:id/revisions/:revisionId/restore'

function shout(failOn?: string): unknown {
  return {
    id: 'shout-titles',
    collection: 'pages',
    up: ({ document }: { document: Record<string, unknown> }) => {
      if (typeof document.title !== 'string') return null
      if (document.title === failOn) throw new Error(`cannot migrate "${failOn}"`)
      return { ...document, title: document.title.toUpperCase() }
    },
  }
}

describe('restoring a revision with migrateOnRestore', () => {
  let appRoot: string
  let preset: BootedPreset | undefined

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-migrate-on-restore-')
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

  async function boot(options: BootOptions): Promise<{ booted: BootedPreset; headers: Record<string, string> }> {
    const booted = await bootPlaygroundPreset(appRoot, undefined, options)
    preset = booted
    return { booted, headers: await booted.login('admin', ADMIN_PASSWORD) }
  }

  async function pageSavedBeforeTheMigration(): Promise<{ id: string; first: string }> {
    const { booted, headers } = await boot({ migrations: { migrations: [] }, migrateOnRestore: true })
    const created = await booted.call('createPage', 'POST /pages', {
      headers,
      body: { locale: 'de', slug: 'restore-check', title: 'First title', status: 'draft', body: [], accent: '#123456' },
    })
    expect(created.status).toBe(200)
    const id = boundaryCast<{ id: string }>(created.result, 'host').id
    const updated = await booted.call('updatePage', 'PATCH /pages/:id', {
      headers,
      params: { id },
      query: {
        locale: 'de',
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
      body: { locale: 'de', title: 'Second title' },
    })
    expect(updated.status).toBe(200)
    const listed = await booted.call('pageRevisions', 'GET /admin/pages/:id/revisions', {
      headers,
      params: { id },
      query: { locale: 'de' },
    })
    const items = boundaryCast<{ items: { id: string; createdAt: number }[] }>(listed.result, 'host').items
    const first = [...items].sort((a, b) => a.createdAt - b.createdAt)[0]?.id
    if (first === undefined) throw new Error('expected the page to have revisions')
    await booted.kestrel.stop()
    preset = undefined
    await new Promise((resolve) => setTimeout(resolve, 5))
    return { id, first }
  }

  it('boots a restore pipeline that runs migrations.upgrade right after revisions.restore', async () => {
    const { booted } = await boot({ migrations: { migrations: [shout()] }, migrateOnRestore: true })
    const steps =
      booted.kestrel.describe().pipelines.find((pipeline) => pipeline.name === 'restorePageRevision')?.steps ?? []
    const names = JSON.stringify(steps)
    expect(names.indexOf('migrations.upgrade:pages')).toBeGreaterThan(names.indexOf('revisions.restore:pages'))
  }, 60_000)

  it('puts back a revision recorded before a migration in the migrated shape', async () => {
    const { id, first } = await pageSavedBeforeTheMigration()
    const { booted, headers } = await boot({ migrations: { migrations: [shout()] }, migrateOnRestore: true })
    const restored = await booted.call('restorePageRevision', RESTORE, {
      headers,
      params: { id, revisionId: first },
      query: {
        locale: 'de',
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
    })
    expect(restored.status).toBe(200)
    expect(boundaryCast<{ title: string }>(restored.result, 'host').title).toBe('FIRST TITLE')
  }, 60_000)

  it('puts back a revision recorded before a migration in the migrated shape without the option', async () => {
    const { id, first } = await pageSavedBeforeTheMigration()
    const { booted, headers } = await boot({ migrations: { migrations: [shout()] } })
    const restored = await booted.call('restorePageRevision', RESTORE, {
      headers,
      params: { id, revisionId: first },
      query: {
        locale: 'de',
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
    })
    expect(restored.status).toBe(200)
    expect(boundaryCast<{ title: string }>(restored.result, 'host').title).toBe('FIRST TITLE')
  }, 60_000)

  it('puts the revision back unmigrated with the option set to false', async () => {
    const { id, first } = await pageSavedBeforeTheMigration()
    const { booted, headers } = await boot({ migrations: { migrations: [shout()] }, migrateOnRestore: false })
    const restored = await booted.call('restorePageRevision', RESTORE, {
      headers,
      params: { id, revisionId: first },
      query: {
        locale: 'de',
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
    })
    expect(restored.status).toBe(200)
    expect(boundaryCast<{ title: string }>(restored.result, 'host').title).toBe('First title')
  }, 60_000)

  it('answers MIGRATION_FAILED and keeps the page when the migration throws on the restored revision', async () => {
    const { id, first } = await pageSavedBeforeTheMigration()
    const { booted, headers } = await boot({
      migrations: { migrations: [shout('First title')] },
      migrateOnRestore: true,
    })
    const restored = await booted.call('restorePageRevision', RESTORE, {
      headers,
      params: { id, revisionId: first },
      query: {
        locale: 'de',
        expectedUpdatedAt: versionIn(
          await booted.call('readAnyPage', 'GET /admin/pages/:id', {
            headers,
            params: { id },
            query: { locale: 'de' },
          }),
        ),
      },
    })
    expect(restored).toMatchObject({ status: 500, code: 'MIGRATION_FAILED' })
    expect(restored.error).toContain('"shout-titles"')
    const read = await booted.call('readAnyPage', 'GET /admin/pages/:id', {
      headers,
      params: { id },
      query: { locale: 'de' },
    })
    expect(boundaryCast<{ title: string }>(read.result, 'host').title).toBe('SECOND TITLE')
  }, 60_000)
})
