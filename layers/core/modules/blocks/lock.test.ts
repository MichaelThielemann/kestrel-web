import { describe, expect, it } from 'vitest'
import {
  blockLockOf,
  compareBlockLock,
  evaluateBlockLock,
  lockDiffLines,
  parseBlockLock,
  renderBlockLock,
  BLOCK_LOCK_FILE,
  BLOCK_LOCK_RELEASE_VARIABLE,
} from './lock'
import type { Condition, SerializedBlock, SerializedField } from '../../app/types/kestrel'
import { boundaryCast } from '../../app/utils/cast'

function field(type: SerializedField['type'], extra: Partial<SerializedField> = {}): SerializedField {
  return { type, required: false, unique: false, ...extra }
}

function block(name: string, fields: Record<string, SerializedField>): SerializedBlock {
  return { name, fields }
}

const hero = block('hero', { title: field('text', { required: true }), image: field('media') })
const teaser = block('teaser', { text: field('richtext') })

describe('block lock file', () => {
  it('is named so the schema scan does not bundle it as a body schema', () => {
    expect(BLOCK_LOCK_FILE).toBe('schemas/pages.body.lock.json')
    expect(BLOCK_LOCK_FILE.endsWith('.body.json')).toBe(false)
  })

  it("records every block with its props' type, requiredness and default, sorted by name", () => {
    const lock = blockLockOf(
      [teaser, block('cta', { href: field('link', { required: true, default: { type: 'external' } }) }), hero],
      [],
    )
    expect(Object.keys(lock.blocks)).toEqual(['cta', 'hero', 'teaser'])
    expect(lock.blocks.cta).toEqual({ href: { type: 'link', required: true, default: true } })
    expect(lock.blocks.hero).toEqual({
      image: { type: 'media', required: false, default: false },
      title: { type: 'text', required: true, default: false },
    })
  })

  it('tells a relation by its target and cardinality and a stored type by its storage type', () => {
    const lock = blockLockOf(
      [
        block('list', {
          items: field('relation', { relation: { collection: 'news', many: true } }),
          when: field('custom', { storageType: 'number' }),
        }),
      ],
      [],
    )
    expect(lock.blocks.list?.items?.type).toBe('relation:news[]')
    expect(lock.blocks.list?.when?.type).toBe('custom>number')
  })

  it('renders and parses back to the same lock, with the newest migration file it was written against', () => {
    const lock = blockLockOf([hero], ['2026-01-01-a.ts'])
    expect(renderBlockLock(lock).endsWith('\n')).toBe(true)
    expect(parseBlockLock(renderBlockLock(lock))).toEqual({ lock })
  })

  it.each([
    ['not json'],
    ['[]'],
    ['{"version":2,"blocks":{}}'],
    ['{"version":1,"lastMigration":null,"blocks":{"hero":{"title":{"type":1}}}}'],
  ])('refuses %s', (text) => {
    const result = parseBlockLock(text)
    expect('error' in result && result.error.includes(BLOCK_LOCK_FILE)).toBe(true)
  })
})

describe('comparing the lock with the current blocks', () => {
  const locked = blockLockOf([hero, teaser], [])

  it('finds nothing when the blocks are as locked', () => {
    expect(compareBlockLock(locked, blockLockOf([hero, teaser], []))).toEqual([])
  })

  it('lets a new block, a new optional prop, a new required prop with a default and a relaxed prop pass', () => {
    const current = blockLockOf(
      [
        block('hero', {
          title: field('text'),
          image: field('media'),
          subtitle: field('text'),
          tone: field('text', { required: true, default: 'plain' }),
        }),
        teaser,
        block('banner', { text: field('text', { required: true }) }),
      ],
      [],
    )
    expect(compareBlockLock(locked, current)).toEqual([])
  })

  it('reports a removed block, a removed prop, a changed type and a new or newly required prop without a default', () => {
    const current = blockLockOf(
      [
        block('hero', { title: field('richtext', { required: true }), cta: field('link', { required: true }) }),
        block('teaser', { text: field('richtext', { required: true }) }),
      ],
      [],
    )
    expect(compareBlockLock(locked, current)).toEqual([
      { kind: 'prop-removed', block: 'hero', prop: 'image' },
      { kind: 'prop-type-changed', block: 'hero', prop: 'title', from: 'text', to: 'richtext' },
      { kind: 'prop-required', block: 'hero', prop: 'cta', added: true },
      { kind: 'prop-required', block: 'teaser', prop: 'text', added: false },
    ])
    expect(compareBlockLock(locked, blockLockOf([hero], []))).toEqual([{ kind: 'block-removed', block: 'teaser' }])
  })

  it('reports a required prop that loses its default, since a stored page may lack its value', () => {
    const toned = (extra: Partial<SerializedField>) =>
      blockLockOf([block('hero', { tone: field('text', { required: true, ...extra }) })], [])
    expect(compareBlockLock(toned({ default: 'plain' }), toned({}))).toEqual([
      { kind: 'prop-default-lost', block: 'hero', prop: 'tone' },
    ])
    expect(compareBlockLock(toned({}), toned({}))).toEqual([])
  })

  it.each([
    ['text', ''],
    ['text', null],
    ['media', []],
    ['dateRange', { from: null, to: null }],
    ['dateRange', { from: 0, to: null }],
  ])('counts the empty default of a %s field %j as none, as the block schema does', (type, empty) => {
    const current = blockLockOf(
      [block('hero', { ...hero.fields, tone: field(type, { required: true, default: empty }) }), teaser],
      [],
    )
    expect(compareBlockLock(locked, current)).toEqual([
      { kind: 'prop-required', block: 'hero', prop: 'tone', added: true },
    ])
  })

  it('lists every difference, additions included, in the diff a release prints', () => {
    const current = blockLockOf(
      [
        block('hero', { title: field('richtext', { required: true }), subtitle: field('text') }),
        block('banner', { text: field('text') }),
      ],
      [],
    )
    expect(lockDiffLines(locked, current)).toEqual([
      '- block "teaser"',
      '+ block "banner"',
      '- block "hero": prop "image" (media)',
      '~ block "hero": prop "title" text -> richtext',
      '+ block "hero": prop "subtitle" (text)',
    ])
  })
})

describe('the default of a prop that a condition of a required prop reads', () => {
  const shownBy = (condition: Condition, dated: Partial<SerializedField>, format: Partial<SerializedField> = {}) =>
    blockLockOf(
      [
        block('news', {
          dated: field('boolean', dated),
          title: field('text', { default: 'News' }),
          format: field('text', { required: true, condition, ...format }),
        }),
      ],
      [],
    )
  const dated: Condition = { field: 'dated', is: true }
  const changed = (from?: unknown, to?: unknown) => ({
    kind: 'prop-default-changed',
    block: 'news',
    prop: 'dated',
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  })

  it('is recorded, and only there', () => {
    const { news } = shownBy(dated, { default: false }).blocks
    expect(news?.dated).toEqual({ type: 'boolean', required: false, default: true, inCondition: { default: false } })
    expect(news?.title).toEqual({ type: 'text', required: false, default: true })
    expect(shownBy(dated, {}).blocks.news?.dated?.inCondition).toEqual({})
    expect(shownBy(dated, { default: false }, { required: false }).blocks.news?.dated).not.toHaveProperty('inCondition')
  })

  it.each<[string, Condition]>([
    ['alone', dated],
    ['with the ./ form of its path', { field: './dated', is: true }],
    [
      'inside and, or and not',
      {
        and: [{ field: 'title' }, { or: [{ field: 'title', is: 'x' }, { not: { field: 'dated', op: { ne: true } } }] }],
      },
    ],
  ])('is reported when it changes, read %s', (_, condition) => {
    const lock = (extra: Partial<SerializedField>) => shownBy(condition, extra)
    expect(compareBlockLock(lock({ default: false }), lock({ default: true }))).toEqual([changed(false, true)])
    expect(compareBlockLock(lock({}), lock({ default: true }))).toEqual([changed(undefined, true)])
    expect(compareBlockLock(lock({ default: true }), lock({}))).toEqual([changed(true)])
    expect(compareBlockLock(lock({ default: true }), lock({ default: true }))).toEqual([])
  })

  it('passes a changed default that no condition of a required prop reads', () => {
    const optional = (value: boolean) => shownBy(dated, { default: value }, { required: false })
    expect(compareBlockLock(optional(false), optional(true))).toEqual([])
  })

  it('is not recorded for a row of a repeater, whose stored rows get no default', () => {
    const rows = (value: boolean) =>
      blockLockOf(
        [
          block('list', {
            rows: field('repeater', {
              options: {
                fields: {
                  dated: field('boolean', { default: value }),
                  format: field('text', { required: true, condition: dated }),
                },
              },
            }),
          }),
        ],
        [],
      )
    expect(compareBlockLock(rows(false), rows(true))).toEqual([])
  })

  it('survives the lock file, an object with an undefined member included', () => {
    const lock = shownBy(dated, { default: { from: 1, to: undefined } })
    expect(parseBlockLock(renderBlockLock(lock))).toEqual({ lock })
    expect(
      'lock' in parseBlockLock(renderBlockLock(lock)) &&
        compareBlockLock(lock, shownBy(dated, { default: { from: 1, to: undefined } })),
    ).toEqual([])
    expect(
      parseBlockLock(
        '{"version":1,"lastMigration":null,"blocks":{"news":{"dated":{"type":"boolean","required":false,"default":true,"inCondition":1}}}}',
      ),
    ).toHaveProperty('error')
  })

  it('leaves a condition the build refuses to the build', () => {
    expect(() => shownBy(boundaryCast<Condition>({ and: 'x' }, 'json'), {})).not.toThrow()
  })

  it('is named in the message and in the diff, a long text shortened', () => {
    const before = shownBy(dated, { default: false })
    const outcome = evaluateBlockLock({
      lockText: renderBlockLock(before),
      definitions: [
        block('news', {
          dated: field('boolean', { default: true }),
          title: field('text', { default: 'News' }),
          format: field('text', { required: true, condition: dated }),
        }),
      ],
      migrationFiles: [],
      release: false,
    })
    expect(outcome.status === 'violated' && outcome.message).toContain(
      'block "news": prop "dated" changed its default from false to true, which a condition of a required prop reads',
    )
    expect(lockDiffLines(before, shownBy(dated, { default: true }))).toEqual([
      '~ block "news": prop "dated" default false -> true',
    ])
    expect(lockDiffLines(before, shownBy(dated, { default: 'x'.repeat(100) }))[0]).toBe(
      `~ block "news": prop "dated" default false -> "${'x'.repeat(58)}…`,
    )
    expect(lockDiffLines(before, shownBy(dated, {}))).toEqual(['~ block "news": prop "dated" default false -> none'])
    const unread = shownBy(dated, { default: false }, { required: false })
    expect(lockDiffLines(unread, before)).toContain(
      '~ block "news": prop "dated" now read by a condition of a required prop, default false',
    )
    expect(lockDiffLines(before, unread)).toContain(
      '~ block "news": prop "dated" no longer read by a condition of a required prop',
    )
  })

  it('says of a required prop without a default that it lost it', () => {
    const outcome = evaluateBlockLock({
      lockText: renderBlockLock(shownBy(dated, { required: true, default: true })),
      definitions: [
        block('news', {
          dated: field('boolean', { required: true }),
          title: field('text', { default: 'News' }),
          format: field('text', { required: true, condition: dated }),
        }),
      ],
      migrationFiles: [],
      release: false,
    })
    expect(outcome.status === 'violated' && outcome.changes).toEqual([
      { kind: 'prop-default-lost', block: 'news', prop: 'dated' },
    ])
    expect(outcome.status === 'violated' && outcome.message).toContain(
      'block "news": required prop "dated" lost its default',
    )
  })
})

describe('evaluating the lock', () => {
  const lockText = renderBlockLock(blockLockOf([hero, teaser], ['2026-01-01-a.ts']))
  const changed = [hero]
  const run = (overrides: Partial<Parameters<typeof evaluateBlockLock>[0]> = {}) =>
    evaluateBlockLock({
      lockText,
      definitions: changed,
      migrationFiles: ['2026-01-01-a.ts'],
      release: false,
      ...overrides,
    })

  it('compares nothing when there is no lock file', () => {
    expect(
      evaluateBlockLock({ lockText: undefined, definitions: changed, migrationFiles: [], release: false }),
    ).toEqual({ status: 'absent' })
  })

  it('passes unchanged blocks and benign additions without a message', () => {
    expect(run({ definitions: [hero, teaser] })).toEqual({ status: 'unchanged' })
    expect(run({ definitions: [hero, teaser, block('banner', { text: field('text') })] })).toEqual({
      status: 'unchanged',
    })
  })

  it('names the changed blocks and the way to release them when the schema left the lock', () => {
    const outcome = run()
    expect(outcome.status).toBe('violated')
    if (outcome.status !== 'violated') return
    expect(outcome.message).toContain('block "teaser" was removed')
    expect(outcome.message).toContain('renameBlock')
    expect(outcome.message).toContain(`${BLOCK_LOCK_RELEASE_VARIABLE}=release nuxt build`)
    expect(outcome.message).toContain(BLOCK_LOCK_FILE)
  })

  it('is lifted by a migration file the lock does not know yet', () => {
    const outcome = run({ migrationFiles: ['2026-01-01-a.ts', '2026-02-01-b.ts'] })
    expect(outcome.status).toBe('migrated')
    if (outcome.status === 'migrated') expect(outcome.changes).toEqual([{ kind: 'block-removed', block: 'teaser' }])
  })

  it('is not lifted by a migration file that sorts before the newest one the lock knows', () => {
    expect(run({ migrationFiles: ['2025-12-01-old.ts', '2026-01-01-a.ts'] }).status).toBe('violated')
  })

  it('is lifted by any migration file when the lock was written without one', () => {
    const text = renderBlockLock(blockLockOf([hero, teaser], []))
    expect(run({ lockText: text, migrationFiles: ['2026-01-01-a.ts'] }).status).toBe('migrated')
  })

  it('records the newest migration file name in the lock', () => {
    expect(blockLockOf([hero], ['2026-02-01-b.ts', '2026-01-01-a.ts']).lastMigration).toBe('2026-02-01-b.ts')
    expect(blockLockOf([hero], []).lastMigration).toBeNull()
  })

  it('treats a lock that cannot be read as a violation that names the file', () => {
    const outcome = run({ lockText: '{' })
    expect(outcome.status).toBe('violated')
    if (outcome.status === 'violated') expect(outcome.message).toContain(BLOCK_LOCK_FILE)
  })

  it('rewrites the lock on release and returns the diff, even for a violation', () => {
    const outcome = run({ release: true, migrationFiles: ['2026-01-01-a.ts', '2026-02-01-b.ts'] })
    expect(outcome.status).toBe('released')
    if (outcome.status !== 'released') return
    expect(outcome.created).toBe(false)
    expect(outcome.diff).toEqual(['- block "teaser"'])
    expect(parseBlockLock(outcome.text)).toEqual({ lock: blockLockOf(changed, ['2026-01-01-a.ts', '2026-02-01-b.ts']) })
  })

  it('creates the lock on release when there is none, and leaves a matching lock alone', () => {
    const created = evaluateBlockLock({ lockText: undefined, definitions: changed, migrationFiles: [], release: true })
    expect(created).toMatchObject({ status: 'released', created: true, diff: ['+ block "hero"'] })
    expect(run({ release: true, definitions: [hero, teaser] })).toEqual({ status: 'unchanged' })
  })
})
