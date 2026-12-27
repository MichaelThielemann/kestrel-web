import { describe, expect, it } from 'vitest'
import type { Migration } from '@michaelthielemann/kestrel-contracts/migrations'
import { blockTimeMigrationId, layerMigrationIds, layerMigrationPlan, layerMigrations } from './layer-migrations'
import { TIME_OF_DAY_PATTERN } from './field-type-names'

const TIME = { anyOf: [{ type: 'string', pattern: TIME_OF_DAY_PATTERN }, { type: 'null' }] }

const SCHEMA = {
  $defs: {
    hours: {
      properties: {
        props: {
          properties: {
            opens: TIME,
            note: { type: 'string' },
            rows: { type: 'array', items: { properties: { at: TIME } } },
          },
        },
      },
    },
    gallery: { properties: { props: { properties: { title: { type: 'string' } } } } },
  },
}

const MODEL = {
  locales: ['de', 'en'],
  types: {
    pages: { kind: 'multi', fields: { slug: 'string', body: { type: 'json', localized: true } } },
    blog: { kind: 'multi', mount: true, fields: { slug: 'string', body: { type: 'json' } } },
    news: { kind: 'multi', mount: true, fields: { slug: 'string', body: { type: 'json' } } },
    settings: { kind: 'single', fields: { body: 'json' } },
    welcome: { kind: 'single', fields: { body: { type: 'json' } } },
    imprint: { kind: 'single', fields: { body: { type: 'json' } } },
  },
}

const COLLECTIONS_UI = { welcome: { editor: 'blocks' } }

function migrationFor(collection: string, zone: () => string = () => 'Europe/Berlin'): Migration {
  const found = layerMigrations(
    layerMigrationPlan(MODEL, COLLECTIONS_UI, SCHEMA, (name) => name === 'news'),
    zone,
  ).find((migration) => migration.collection === collection)
  if (found === undefined) throw new Error(`no migration for ${collection}`)
  return found
}

function bodyOf(migration: Migration, body: unknown): unknown {
  const result = migration.up({ document: { id: 'd', createdAt: 0, updatedAt: 0, body } })
  return result === null ? undefined : result.body
}

describe("the plan of the layer's content migrations", () => {
  it('names the collections whose block body holds a time prop, a single one with the block editor included, and not those with a schema of their own or no block editor', () => {
    const plan = layerMigrationPlan(MODEL, COLLECTIONS_UI, SCHEMA, (name) => name === 'news')
    expect(plan.collections).toEqual(['pages', 'blog', 'welcome'])
    expect(layerMigrationIds(plan)).toEqual([
      blockTimeMigrationId('pages'),
      blockTimeMigrationId('blog'),
      blockTimeMigrationId('welcome'),
    ])
    expect(blockTimeMigrationId('pages')).toBe('kestrel-web.block-time-of-day-pages')
  })

  it('is empty when no block declares a time prop', () => {
    const schema = { $defs: { gallery: SCHEMA.$defs.gallery } }
    expect(layerMigrationPlan(MODEL, COLLECTIONS_UI, schema, () => false).collections).toEqual([])
    expect(layerMigrationPlan(MODEL, COLLECTIONS_UI, undefined, () => false).collections).toEqual([])
  })
})

describe('the migration of the milliseconds in a time prop', () => {
  const winter = Date.UTC(2026, 0, 15, 8, 30)
  const summer = Date.UTC(2026, 6, 15, 8, 30)

  it('converts a number to HH:mm in the site time zone, in winter and in summer', () => {
    const migration = migrationFor('pages')
    const body = [
      { type: 'hours', props: { opens: winter } },
      { type: 'hours', props: { opens: summer } },
    ]
    expect(bodyOf(migration, body)).toEqual([
      { type: 'hours', props: { opens: '09:30' } },
      { type: 'hours', props: { opens: '10:30' } },
    ])
  })

  it('converts the numbers in the rows of a repeater and in blocks nested in slots, and leaves every other prop', () => {
    const body = [
      {
        type: 'section',
        slots: {
          main: [{ type: 'hours', props: { opens: winter, note: 5, rows: [{ at: winter }, { at: '07:00' }] } }],
        },
      },
    ]
    expect(bodyOf(migrationFor('blog'), body)).toEqual([
      {
        type: 'section',
        slots: {
          main: [{ type: 'hours', props: { opens: '09:30', note: 5, rows: [{ at: '09:30' }, { at: '07:00' }] } }],
        },
      },
    ])
  })

  it('leaves a string, null and a missing prop, so a second run changes nothing', () => {
    const migration = migrationFor('pages')
    const body = [
      { type: 'hours', props: { opens: '08:00', rows: [{ at: null }] } },
      { type: 'hours', props: {} },
      { type: 'gallery', props: { title: 'x' } },
    ]
    expect(bodyOf(migration, body)).toEqual(body)
    const once = bodyOf(migration, [{ type: 'hours', props: { opens: winter } }])
    expect(bodyOf(migration, once)).toEqual(once)
  })

  it('converts at midnight to 00:00, not 24:00', () => {
    expect(
      bodyOf(
        migrationFor('pages', () => 'UTC'),
        [{ type: 'hours', props: { opens: Date.UTC(2026, 0, 15, 0, 0) } }],
      ),
    ).toEqual([{ type: 'hours', props: { opens: '00:00' } }])
  })

  it('asks for the zone only when a number is found, and fails naming the setting when none is set', () => {
    const unset = (): string => {
      throw new Error('public.kestrelTimeZone is not set')
    }
    const migration = migrationFor('pages', unset)
    expect(() => bodyOf(migration, [{ type: 'hours', props: { opens: '08:00' } }])).not.toThrow()
    expect(() => bodyOf(migration, [{ type: 'hours', props: { opens: winter } }])).toThrow('public.kestrelTimeZone')
  })

  it('converts the body of a single collection with the block editor', () => {
    expect(bodyOf(migrationFor('welcome'), [{ type: 'hours', props: { opens: summer } }])).toEqual([
      { type: 'hours', props: { opens: '10:30' } },
    ])
  })

  it('leaves a document without blocks alone', () => {
    expect(bodyOf(migrationFor('pages'), null)).toBeNull()
  })
})
