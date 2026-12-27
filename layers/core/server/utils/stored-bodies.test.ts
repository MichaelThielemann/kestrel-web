import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Kestrel } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { PERSISTENCE, type Persistence } from '@michaelthielemann/kestrel-contracts/persistence2'
import { VALIDATE, type Validate } from '@michaelthielemann/kestrel-contracts/validate'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { blockSchema } from '../../block-schema'
import { warnAboutStoredBodies } from './stored-bodies'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

const dirs: string[] = []
const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const pagesSchema = blockSchema([{ name: 'hero', fields: { heading: { type: 'text' } } }])
const newsSchema = {
  type: 'array',
  items: { type: 'object', properties: { type: { const: 'teaser' } }, required: ['type'] },
}
const types = {
  pages: { kind: 'multi', fields: { body: { type: 'json', localized: true } } },
  news: { kind: 'multi', fields: { body: { type: 'json' } } },
  notes: { kind: 'multi', fields: { body: { type: 'json' } } },
}

async function seeded(rows: Record<string, Array<Record<string, unknown>>>): Promise<Persistence> {
  const root = tempDir('kestrel-stored-bodies-')
  dirs.push(root)
  const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
  closers.push(() => db.close())
  await db.ensureCollection('pages', { body__de: 'json', body__en: 'json' })
  await db.ensureCollection('news', { body: 'json' })
  await db.ensureCollection('notes', { body: 'json' })
  for (const [collection, list] of Object.entries(rows)) for (const row of list) await db.createOne(collection, row)
  return db
}

async function validator(
  schemas: Record<string, Record<string, unknown>>,
  limits = { maxDepth: 32, maxNodes: 20_000 },
): Promise<Validate> {
  const created = await createValidator({ schemas, ...limits }, process.cwd(), silentLogger)
  closers.push(() => created.close())
  return created
}

function host(contracts: { db?: Persistence; validate?: Validate }): Pick<Kestrel, 'contracts'> {
  const find = (contract: unknown): unknown =>
    contract === PERSISTENCE ? contracts.db : contract === VALIDATE ? contracts.validate : undefined
  return boundaryCast<Pick<Kestrel, 'contracts'>>({ contracts: { find, names: () => [] } }, 'host')
}

function logger() {
  return { warn: vi.fn(), error: vi.fn() }
}

describe('the boot check of stored page bodies', () => {
  it('warns once with the number of documents whose body does not match its target in the running validator', async () => {
    const db = await seeded({
      pages: [
        { id: 'p1', body__de: [{ type: 'banner' }], body__en: [{ type: 'hero', props: { subtitle: 'x' } }] },
        { id: 'p2', body__de: [{ type: 'hero', props: { heading: 'Hi' } }] },
      ],
      news: [
        { id: 'n1', body: [{ type: 'hero' }] },
        { id: 'n2', body: [{ type: 'teaser' }] },
      ],
      notes: [{ id: 'o1', body: [{ type: 'anything' }] }],
    })
    const log = logger()
    await warnAboutStoredBodies(
      host({
        db,
        validate: await validator({ 'pages.body': pagesSchema, 'news.body': newsSchema, 'settings.navigation': {} }),
      }),
      { types, locales: ['de', 'en'], logger: log },
    )

    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.warn.mock.calls[0]?.[0]).toContain('2 stored document(s)')
    expect(log.warn.mock.calls[0]?.[1]).toEqual({ documents: 2, collections: ['pages', 'news'] })
    expect(log.error).not.toHaveBeenCalled()
  })

  it('applies the limits of the running validator', async () => {
    const db = await seeded({
      pages: [{ id: 'p1', body__de: Array.from({ length: 30 }, () => ({ type: 'hero', props: { heading: 'Hi' } })) }],
    })
    const log = logger()
    await warnAboutStoredBodies(
      host({ db, validate: await validator({ 'pages.body': pagesSchema }, { maxDepth: 32, maxNodes: 200 }) }),
      { types, locales: ['de'], logger: log },
    )
    expect(log.warn).not.toHaveBeenCalled()

    await warnAboutStoredBodies(
      host({ db, validate: await validator({ 'pages.body': pagesSchema }, { maxDepth: 32, maxNodes: 50 }) }),
      { types, locales: ['de'], logger: log },
    )
    expect(log.warn).toHaveBeenCalledTimes(1)
  })

  it('warns nothing when every stored body matches', async () => {
    const db = await seeded({
      pages: [{ id: 'p1', body__de: [{ type: 'hero', props: { heading: 'Hi' } }], body__en: null }],
    })
    const log = logger()
    await warnAboutStoredBodies(host({ db, validate: await validator({ 'pages.body': pagesSchema }) }), {
      types,
      locales: ['de', 'en'],
      logger: log,
    })
    expect(log.warn).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })

  it('reads nothing without a validator or without a body target', async () => {
    const findMany = vi.fn()
    const db = boundaryCast<Persistence>({ findMany }, 'host')
    const log = logger()
    await warnAboutStoredBodies(host({ db }), { types, locales: [], logger: log })
    await warnAboutStoredBodies(host({ db, validate: await validator({ 'settings.navigation': {} }) }), {
      types,
      locales: [],
      logger: log,
    })
    expect(findMany).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
  })

  it('logs a check that fails and resolves instead of throwing', async () => {
    const db = boundaryCast<Persistence>({ findMany: () => Promise.reject(new Error('disk gone')) }, 'host')
    const log = logger()
    await expect(
      warnAboutStoredBodies(host({ db, validate: await validator({ 'pages.body': pagesSchema }) }), {
        types,
        locales: ['de'],
        logger: log,
      }),
    ).resolves.toBeUndefined()
    expect(log.error).toHaveBeenCalledWith(
      'blocks: the stored page bodies could not be checked against the schemas of this build',
      { reason: 'disk gone' },
    )
    expect(log.warn).not.toHaveBeenCalled()
  })
})
