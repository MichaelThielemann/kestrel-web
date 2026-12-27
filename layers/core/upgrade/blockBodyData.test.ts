import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { blockBodyFindings } from './blockBodyData'
import { blockBodyColumns } from './blockBodies'
import { docsAnchor } from './ruleHelpers'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const HERO = `<script setup lang="ts">
defineProps({
  heading: textField({ required: true, label: 'Heading' }),
  accent: field('color', { label: 'Accent' }),
  cta: linkField({ label: 'Call to action' }),
})
defineBlock({ label: 'Hero', slots: ['default'] })
</script>

<template><section><slot /></section></template>
`

const TEASER = `<script setup lang="ts">
defineProps({ title: textField({ label: 'Title' }) })
defineBlock({ label: 'Teaser' })
</script>

<template><p /></template>
`

const FIELD_TYPES = `import { defineFieldTypes } from "#kestrel/collections-ui";

export default defineFieldTypes({
  color: { storage: "text", schema: { type: "string", pattern: "^#[0-9a-f]{6}$" } },
});
`

const model = {
  locales: ['de', 'en'],
  defaultLocale: 'de',
  types: {
    settings: { kind: 'single', fields: { title: { type: 'text' }, body: { type: 'json' } } },
    pages: {
      kind: 'multi',
      fields: { slug: { type: 'slug', localized: true }, body: { type: 'json', localized: true } },
    },
    news: { kind: 'multi', mount: true, fields: { slug: { type: 'slug' }, body: { type: 'json' } } },
    events: { kind: 'multi', mount: true, fields: { slug: { type: 'slug' }, body: { type: 'json' } } },
    notes: { kind: 'multi', fields: { body: { type: 'json' } } },
    welcome: { kind: 'single', fields: { body: { type: 'json', localized: true } } },
    imprint: { kind: 'single', fields: { body: { type: 'json' } } },
  },
}
const collectionsUi: Record<string, unknown> = {
  welcome: { editor: 'blocks' },
  settings: { editor: 'blocks' },
  imprint: { editor: 'fields' },
}

function project(files: Record<string, string>): string {
  const root = tempDir('kestrel-block-body-')
  dirs.push(root)
  for (const [file, content] of Object.entries({
    'app/blocks/Hero.vue': HERO,
    'app/blocks/Teaser.vue': TEASER,
    'shared/field-types.ts': FIELD_TYPES,
    ...files,
  })) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  return root
}

async function seeded(root: string, rows: Record<string, Array<Record<string, unknown>>>) {
  const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
  await db.ensureCollection('pages', { slug__de: 'string', slug__en: 'string', body__de: 'json', body__en: 'json' })
  await db.ensureCollection('news', { slug: 'string', body: 'json' })
  await db.ensureCollection('events', { slug: 'string', body: 'json' })
  await db.ensureCollection('settings', { title: 'string', body: 'json' })
  await db.ensureCollection('welcome', { body__de: 'json', body__en: 'json' })
  await db.ensureCollection('imprint', { body: 'json' })
  for (const [collection, list] of Object.entries(rows)) for (const row of list) await db.createOne(collection, row)
  return db
}

const hero = (props: Record<string, unknown>, slots?: Record<string, unknown[]>) => ({
  type: 'hero',
  props: { heading: 'Hi', ...props },
  ...(slots === undefined ? {} : { slots }),
})

describe('stored bodies checked against the block schema', () => {
  it('reports a renamed block type with the documents, locales and the renameBlock helper, as a warning', async () => {
    const root = project({})
    const db = await seeded(root, {
      pages: [
        { id: 'p1', slug__de: 'a', body__de: [{ type: 'banner', props: {} }], body__en: [hero({})] },
        {
          id: 'p2',
          slug__de: 'b',
          body__de: [hero({}, { default: [{ type: 'banner', props: {} }] })],
          body__en: [{ type: 'banner' }],
        },
      ],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => [f.rule, f.severity, f.tier, f.where.path])).toEqual([
        ['data/block-body', 'warning', 'data', 'pages.body'],
      ])
      expect(findings[0]?.message).toContain('blocks of type "banner"')
      expect(findings[0]?.message).toContain('p1 (de), p2 (de), p2 (en)')
      expect(findings[0]?.suggestion).toContain('renameBlock(document, "banner"')
      expect(findings[0]?.docs).toBe(docsAnchor('the-generated-page-body-schema'))
    } finally {
      db.close()
    }
  })

  it("keeps checking every block when one block's fieldLayout leaves out a field", async () => {
    const gappedTeaser = TEASER.replace(
      "defineBlock({ label: 'Teaser' })",
      "defineBlock({ label: 'Teaser', fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }] })",
    ).replace("title: textField({ label: 'Title' })", "title: textField({ label: 'Title' }), kicker: textField()")
    const root = project({ 'app/blocks/Teaser.vue': gappedTeaser })
    const db = await seeded(root, {
      pages: [
        {
          id: 'p1',
          slug__de: 'a',
          body__de: [
            { type: 'banner', props: {} },
            { type: 'teaser', props: { title: 'x', kicker: 'y' } },
          ],
        },
      ],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.id)).toEqual(['data/block-body:pages.body:unknown-type:banner'])
    } finally {
      db.close()
    }
  })

  it('reports a prop the block no longer declares with the block type and the renameProp and omit helpers', async () => {
    const root = project({})
    const db = await seeded(root, { pages: [{ id: 'p1', slug__de: 'a', body__de: [hero({ subtitle: 'old' })] }] })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings).toHaveLength(1)
      expect(findings[0]?.severity).toBe('warning')
      expect(findings[0]?.message).toContain('prop "subtitle" on blocks of type "hero"')
      expect(findings[0]?.message).toContain('p1 (de)')
      expect(findings[0]?.suggestion).toContain('renameProp(block, "subtitle"')
      expect(findings[0]?.suggestion).toContain('omit()')
    } finally {
      db.close()
    }
  })

  it('reports a field a row no longer declares and a slot that is gone, once for all rows that hold it', async () => {
    const root = project({
      'app/blocks/Hours.vue': `<script setup lang="ts">
defineProps({ rows: repeaterField({ fields: { day: textField(), parts: repeaterField({ fields: { from: textField() } }) } }) })
defineBlock({ label: 'Hours' })
</script>

<template><p /></template>
`,
    })
    const rows = [
      { day: 'Mon', old: 'x' },
      { day: 'Tue', old: 'y', parts: [{ from: '9', until: '17' }] },
    ]
    const db = await seeded(root, {
      pages: [
        { id: 'p1', slug__de: 'a', body__de: [{ type: 'hours', props: { rows } }, hero({}, { aside: [hero({})] })] },
      ],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.id).toSorted()).toEqual(
        ['hero.aside', 'hours.rows.old', 'hours.rows.parts.until']
          .map((name) => `data/block-body:pages.body:unexpected-${name === 'hero.aside' ? 'slot' : 'row-prop'}:${name}`)
          .toSorted(),
      )
      expect(findings.map((f) => f.message).join('\n')).toContain(
        '1 stored document(s) keep the field "rows.old" in rows of blocks of type "hours" in "pages.body", which the block no longer declares: p1 (de)',
      )
      expect(findings.map((f) => f.message).join('\n')).toContain('keep the slot "aside" on blocks of type "hero"')
      for (const f of findings) expect(f.suggestion).toContain('asks before a save removes it')
    } finally {
      db.close()
    }
  })

  it('finds what no field declares as the server does, on the block itself and inside a value, and still checks everything beside it', async () => {
    const root = project({})
    const body = [
      { ...hero({ cta: { type: 'external', url: '/a', icon: 'plus' }, accent: 'red' }), width: 'wide' },
      { type: 'banner', props: {} },
      hero({ accent: 'blue' }),
    ]
    const db = await seeded(root, { pages: [{ id: 'p1', slug__de: 'a', body__de: body }] })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.id).toSorted()).toEqual(
        [
          'unexpected-part:hero.cta.icon',
          'unexpected-part:hero.width',
          'unknown-type:banner',
          expect.stringContaining('mismatch:hero/props/accent') as unknown,
        ]
          .map((id) => (typeof id === 'string' ? `data/block-body:pages.body:${id}` : id))
          .toSorted(),
      )
      const icon = findings.find((f) => f.id.endsWith('cta.icon'))
      expect(icon?.message).toContain(
        'keep the value "cta.icon" in blocks of type "hero" in "pages.body", which the block no longer declares: p1 (de)',
      )
      expect(icon?.suggestion).toContain('asks before a save removes it')
    } finally {
      db.close()
    }
  })

  it('checks a body nested as deep as one can be stored, and deeper, without giving up on the others', async () => {
    const root = project({})
    const nested = (levels: number): unknown[] =>
      Array.from({ length: levels }).reduce<unknown[]>((inner) => [hero({ old: 'x' }, { default: inner })], [])
    const db = await seeded(root, {
      pages: [
        { id: 'p1', slug__de: 'a', body__de: nested(170) },
        { id: 'p2', slug__de: 'b', body__de: nested(400) },
        { id: 'p3', slug__de: 'c', body__de: [hero({ old: 'x' })] },
      ],
    })
    try {
      const messages = (await blockBodyFindings(db, root, model, collectionsUi)).map((f) => f.message)
      expect(messages).toContainEqual(
        expect.stringContaining(
          'keep the prop "old" on blocks of type "hero" in "pages.body", which the block no longer declares: p1 (de), p3 (de)',
        ),
      )
      expect(messages).toContainEqual(expect.stringMatching(/nesting.*p2 \(de\)/))
    } finally {
      db.close()
    }
  })

  it('reports a datetime prop that holds a string or an object instead of milliseconds', async () => {
    const root = project({
      'app/blocks/Event.vue': `<script setup lang="ts">
defineProps({ starts: datetimeField({ label: 'Starts' }), range: datetimeField({ label: 'Range' }) })
defineBlock({ label: 'Event' })
</script>

<template><p /></template>
`,
    })
    const db = await seeded(root, {
      pages: [
        { id: 'p1', slug__de: 'a', body__de: [{ type: 'event', props: { starts: '2026-03-04' } }] },
        { id: 'p2', slug__de: 'b', body__de: [{ type: 'event', props: { range: { start: 1, end: 2 } } }] },
        { id: 'p3', slug__de: 'c', body__de: [{ type: 'event', props: { starts: 1_767_225_600_000, range: null } }] },
      ],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.where.path)).toEqual(['pages.body', 'pages.body'])
      expect(findings.map((f) => f.message).join('\n')).toContain('at /props/starts')
      expect(findings.map((f) => f.message).join('\n')).toContain('at /props/range')
      expect(findings.map((f) => f.message).join('\n')).not.toContain('p3')
    } finally {
      db.close()
    }
  })

  it("reports the milliseconds stored in a time prop as a notice that the layer's migration converts them, and no other number in a text prop", async () => {
    const root = project({
      'app/blocks/Hours.vue': `<script setup lang="ts">
defineProps({ opens: timeField({ label: 'Opens' }), note: textField({ label: 'Note' }), rows: repeaterField({ fields: { at: timeField() } }) })
defineBlock({ label: 'Hours' })
</script>

<template><p /></template>
`,
    })
    const db = await seeded(root, {
      pages: [
        { id: 'p1', slug__de: 'a', body__de: [{ type: 'hours', props: { opens: 28_800_000, note: 5 } }] },
        {
          id: 'p2',
          slug__de: 'b',
          body__de: [{ type: 'hours', props: { opens: '08:00', rows: [{ at: 3_600_000 }] } }],
        },
        { id: 'p3', slug__de: 'c', body__de: [{ type: 'hours', props: { opens: null, rows: [{ at: '09:30' }] } }] },
      ],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      const byId = new Map(findings.map((f) => [f.id, f]))
      const opens = byId.get('data/block-body:pages.body:time-of-day:hours:opens')
      expect(opens?.severity).toBe('info')
      expect(opens?.fix).toEqual({ kind: 'none' })
      expect(opens?.message).toContain('time prop "opens" of blocks of type "hours"')
      expect(opens?.message).toContain('p1 (de)')
      expect(opens?.suggestion).toContain('kestrel-web.block-time-of-day-pages')
      expect(opens?.suggestion).toContain('KESTREL_MIGRATIONS=apply')
      expect(byId.get('data/block-body:pages.body:time-of-day:hours:rows.at')?.severity).toBe('info')
      const note = findings.find((f) => f.id.includes('hours/props/note') || f.message.includes('/props/note'))
      expect(note?.id).not.toContain('time-of-day')
      expect(note?.severity).toBe('warning')
      expect(findings.some((f) => f.message.includes('p3'))).toBe(false)
    } finally {
      db.close()
    }
  })

  it('reports nothing for bodies that match, including a prop of a field type from shared/field-types.ts', async () => {
    const root = project({})
    const db = await seeded(root, {
      pages: [
        {
          id: 'p1',
          slug__de: 'a',
          body__de: [hero({ accent: '#2266cc' }, { default: [{ type: 'teaser', props: { title: 'x' } }] })],
          body__en: null,
        },
      ],
      news: [{ id: 'n1', slug: 'n', body: [{ type: 'teaser', props: {} }] }],
    })
    try {
      expect(await blockBodyFindings(db, root, model, collectionsUi)).toEqual([])
    } finally {
      db.close()
    }
  })

  it("checks a prop of a field type from shared/field-types.ts against that type's schema", async () => {
    const root = project({})
    const db = await seeded(root, { pages: [{ id: 'p1', slug__de: 'a', body__de: [hero({ accent: 'red' })] }] })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings).toHaveLength(1)
      expect(findings[0]?.message).toContain('on blocks of type "hero" at /props/accent')
      expect(findings[0]?.suggestion).toContain('open each document in the admin')
    } finally {
      db.close()
    }
  })

  it('checks a mounted collection without its own schema, and not one with schemas/<name>.body.json or one that is not mounted', async () => {
    const root = project({ 'schemas/events.body.json': '{}' })
    const db = await seeded(root, {
      news: [{ id: 'n1', slug: 'n', body: [{ type: 'banner' }] }],
      events: [{ id: 'e1', slug: 'e', body: [{ type: 'banner' }] }],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.where.path)).toEqual(['news.body'])
      expect(findings[0]?.message).toContain(': n1')
    } finally {
      db.close()
    }
  })

  it('checks a single collection and the settings with the block editor, against their own schema when they bring one, and not a single one without', async () => {
    const root = project({
      'schemas/settings.body.json': JSON.stringify({
        type: 'array',
        items: { type: 'object', properties: { type: { const: 'note' } } },
      }),
    })
    const db = await seeded(root, {
      welcome: [
        {
          id: 'welcome',
          body__de: [hero({})],
          body__en: [{ type: 'banner' }, hero({ cta: { type: 'external', url: 'javascript:alert(1)' } })],
        },
      ],
      settings: [{ id: 'settings', body: [{ type: 'hero' }] }],
      imprint: [{ id: 'imprint', body: [{ type: 'banner' }] }],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.where.path)).toEqual(['settings.body', 'welcome.body', 'welcome.body'])
      expect(findings[0]?.message).toContain('do not match schemas/settings.body.json in "settings.body" at ')
      expect(
        findings
          .slice(1)
          .map((f) => f.message)
          .join('\n'),
      ).toMatch(/blocks of type "banner".*: welcome \(en\)\n.*at \/props\/cta/)
    } finally {
      db.close()
    }
  })

  it('names an unsafe link address in the blocks of a body with a schema of the project, and nothing else the block schema refuses there', async () => {
    const link = { cta: { type: 'external', url: 'javascript:alert(1)' } }
    const root = project({
      'schemas/events.body.json': '{}',
      'schemas/notes.body.json': '{ "type": "array" }',
      'schemas/settings.body.json': '{ "type": "array" }',
    })
    const db = await seeded(root, {
      events: [
        { id: 'e1', slug: 'a', body: [{ type: 'banner' }, hero({ subtitle: 'old' })] },
        { id: 'e2', slug: 'b', body: [hero({}, { default: [hero(link)] })] },
      ],
      settings: [{ id: 'settings', body: [hero(link)] }],
    })
    await db.ensureCollection('notes', { body: 'json' })
    await db.createOne('notes', { id: 'n1', body: [hero(link)] })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.where.path)).toEqual(['settings.body', 'events.body', 'notes.body'])
      for (const { message } of findings)
        expect(message).toContain('1 stored document(s) do not match the block schema in "')
      expect(findings[1]?.message).toContain('on blocks of type "hero" at /props/cta/url')
      expect(findings[1]?.message).toMatch(/: e2$/)
    } finally {
      db.close()
    }
  })

  it('checks each locale of a localized body on its own', async () => {
    const root = project({})
    const db = await seeded(root, {
      pages: [{ id: 'p1', slug__de: 'a', body__de: [hero({})], body__en: [hero({ subtitle: 'x' })] }],
    })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings).toHaveLength(1)
      expect(findings[0]?.message).toMatch(/: p1 \(en\)$/)
    } finally {
      db.close()
    }
  })

  it('reports a single not-checked warning when shared/field-types.ts does not load, instead of throwing', async () => {
    const root = project({ 'shared/field-types.ts': "throw new Error('broken field types');\n" })
    const db = await seeded(root, { pages: [{ id: 'p1', slug__de: 'a', body__de: [{ type: 'banner' }] }] })
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => [f.id, f.severity])).toEqual([['data/block-body:not-checked', 'warning']])
      expect(findings[0]?.message).toContain('broken field types')
    } finally {
      db.close()
    }
  })

  it('reports a single not-checked warning when a block cannot be read', async () => {
    const root = project({
      'app/blocks/Broken.vue': '<script setup lang="ts">\ndefineProps({ x: textField(someConstant) })\n</script>\n',
    })
    const db = await seeded(root, {})
    try {
      const findings = await blockBodyFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => [f.id, f.severity])).toEqual([['data/block-body:not-checked', 'warning']])
    } finally {
      db.close()
    }
  })
})

describe('the body columns checked against the block schema', () => {
  it('are the body of pages per locale, and of mounted collections and single ones with the block editor without their own schema', () => {
    expect(blockBodyColumns(model, collectionsUi, (name) => name === 'events')).toEqual([
      { collection: 'settings', column: 'body', locale: null },
      { collection: 'pages', column: 'body__de', locale: 'de' },
      { collection: 'pages', column: 'body__en', locale: 'en' },
      { collection: 'news', column: 'body', locale: null },
      { collection: 'welcome', column: 'body__de', locale: 'de' },
      { collection: 'welcome', column: 'body__en', locale: 'en' },
    ])
  })

  it('are none for a model that cannot be read', () => {
    expect(blockBodyColumns(undefined, collectionsUi, () => false)).toEqual([])
  })
})
