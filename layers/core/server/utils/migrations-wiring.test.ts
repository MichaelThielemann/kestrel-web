import { describe, expect, it } from 'vitest'
import { migrationsNotWired } from './migrations-wiring'

const MODULE = '@michaelthielemann/kestrel-migrations-default'

describe('migrationsNotWired', () => {
  it('names the empty list when migration files exist', () => {
    const problem = migrationsNotWired(
      [{ use: MODULE, config: { migrations: [] } }],
      ['001-rename-hero.ts', '002-drop-teaser.ts'],
    )
    expect(problem).toContain('2 file(s)')
    expect(problem).toContain('pass the #kestrel/migrations list to the migrations module')
    expect(problem).toContain(
      'migrations: { migrations } in presetModuleConfig(), or config.migrations in a hand-written entry',
    )
  })

  it('reads the list of an entry that takes it from defaults', () => {
    const problem = migrationsNotWired(
      [{ use: MODULE, defaults: { from: 'preset', values: { migrations: [] } } }],
      ['001-a.ts'],
    )
    expect(problem).toContain('1 file(s)')
  })

  it('is silent when the entry lists a migration', () => {
    expect(migrationsNotWired([{ use: MODULE, config: { migrations: [{ id: '001' }] } }], ['001-a.ts'])).toBeUndefined()
  })

  it('is silent when no migration file exists', () => {
    expect(migrationsNotWired([{ use: MODULE, config: { migrations: [] } }], [])).toBeUndefined()
  })

  it('is silent when the config has no migrations entry', () => {
    expect(
      migrationsNotWired([{ use: '@michaelthielemann/kestrel-persistence-sqlite', config: {} }], ['001-a.ts']),
    ).toBeUndefined()
  })
})
