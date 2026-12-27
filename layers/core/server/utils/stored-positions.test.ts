import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Kestrel } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { PERSISTENCE } from '@michaelthielemann/kestrel-contracts/persistence2'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { storedPositions } from './stored-positions'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

const model = {
  locales: ['de', 'en'],
  types: { pages: { kind: 'multi', fields: { body: { type: 'json', localized: true } } } },
}
const text = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'text', props: {}, ...extra })

describe('the stored places of blocks', () => {
  let root = ''
  let db: ReturnType<typeof createPersistenceSqlite>
  const host = () =>
    boundaryCast<Pick<Kestrel, 'contracts'>>(
      { contracts: { find: (contract: unknown) => (contract === PERSISTENCE ? db : undefined) } },
      'host',
    )

  beforeEach(async () => {
    root = tempDir('kestrel-stored-positions-')
    db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    await db.ensureCollection('pages', { body__de: 'json', body__en: 'json' })
    await db.createOne('pages', {
      id: 'p1',
      body__de: [
        text('a', { hidden: true }),
        text('b'),
        { id: 'c', type: 'columns', slots: { left: [text('d', { hidden: true }), text('e')] } },
      ],
      body__en: [text('e'), text('f')],
    })
  })
  afterEach(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })

  it('count hidden blocks and follow the parent and the slot, in the language of the page first', async () => {
    const places = await storedPositions(host(), model, { collection: 'pages', id: 'p1', locale: 'de' }, [
      'b',
      'e',
      'f',
      'gone',
    ])
    expect([...places]).toEqual([
      ['b', '2'],
      ['e', '3.left.2'],
      ['f', '2'],
    ])
    expect(
      (await storedPositions(host(), model, { collection: 'pages', id: 'p1', locale: 'en' }, ['e'])).get('e'),
    ).toBe('1')
  })

  it('are empty for a document that is not stored', async () => {
    expect((await storedPositions(host(), model, { collection: 'pages', id: 'p2' }, ['b'])).size).toBe(0)
  })
})
