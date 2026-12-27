import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { requiredGapFindings } from './requiredData'
import { docsAnchor } from './ruleHelpers'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const TEASER = `<script setup lang="ts">
defineProps({
  heading: textField({ label: 'Heading', required: true }),
  rows: repeaterField({ label: 'Rows', fields: { label: textField({ label: 'Label', required: true }) } }),
})
defineBlock({ label: 'Teaser' })
</script>

<template><section /></template>
`

const model = {
  locales: ['de', 'en'],
  defaultLocale: 'de',
  types: {
    settings: {
      kind: 'single',
      fields: { title: { type: 'text', required: true, localized: true }, tags: { type: 'json' } },
    },
    pages: {
      kind: 'multi',
      fields: {
        slug: { type: 'slug', required: true, localized: true },
        title: { type: 'text', required: true, localized: true },
        body: { type: 'json', localized: true },
        status: { type: 'enum', options: ['draft', 'published'], required: true, localized: true },
      },
    },
  },
}

const collectionsUi = {
  settings: {
    fieldOverrides: { tags: { type: 'repeater', options: { fields: { name: { type: 'text', required: true } } } } },
  },
}

function project(): string {
  const root = tempDir('kestrel-required-gaps-')
  dirs.push(root)
  const file = join(root, 'app/blocks/Teaser.vue')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, TEASER)
  return root
}

async function seeded(root: string, settings: Record<string, unknown>, pages: Array<Record<string, unknown>>) {
  const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
  await db.ensureCollection('settings', { title__de: 'string', title__en: 'string', tags: 'json' })
  await db.ensureCollection('pages', {
    slug__de: 'string',
    slug__en: 'string',
    title__de: 'string',
    title__en: 'string',
    body__de: 'json',
    body__en: 'json',
    status__de: 'string',
    status__en: 'string',
  })
  await db.createOne('settings', settings)
  for (const page of pages) await db.createOne('pages', page)
  return db
}

const teaser = (heading: string, label = 'row') => ({
  type: 'teaser',
  props: { heading, rows: [{ label: 'a' }, { label }] },
})
const page = (id: string, status: string, body: unknown) => ({
  id,
  slug__de: id,
  title__de: `Page ${id}`,
  status__de: status,
  body__de: body,
})

describe('stored live content with empty required fields', () => {
  it('lists a live single with a gap and writes nothing', async () => {
    const root = project()
    const db = await seeded(root, { id: 's1', title__de: '', tags: [{ name: 'a' }, { name: '' }] }, [])
    try {
      const findings = await requiredGapFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => [f.id, f.severity, f.tier, f.where.path])).toEqual([
        ['data/required-gaps:settings', 'warning', 'data', 'settings'],
      ])
      expect(findings[0]?.message).toContain('(s1, de): title, tags › row 2 › name')
      expect(findings[0]?.docs).toBe(docsAnchor('required-fields-of-live-content'))
      const row = await db.findOne('settings', { id: 's1' })
      expect(row.ok && row.value?.title__de).toBe('')
    } finally {
      db.close()
    }
  })

  it('names the empty cell of a repeater that shows a field of a declared type', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { checklist: { storage: "json", schema: { type: ["array", "null"] } } };\n',
    )
    const db = await seeded(root, { id: 's1', title__de: 'Site', tags: [{ name: 'a' }, { name: '' }] }, [])
    const typed = {
      ...model,
      types: {
        ...model.types,
        settings: { kind: 'single', fields: { ...model.types.settings.fields, tags: { type: 'checklist' } } },
      },
    }
    try {
      const findings = await requiredGapFindings(db, root, typed, collectionsUi)
      expect(findings.map((f) => f.id)).toEqual(['data/required-gaps:settings'])
      expect(findings[0]?.message).toContain('tags › row 2 › name')
    } finally {
      db.close()
    }
  })

  it("names a live page's block and row, skips drafts, hidden blocks and complete pages", async () => {
    const root = project()
    const db = await seeded(root, { id: 's1', title__de: 'Site' }, [
      page('p1', 'published', [teaser('', '')]),
      page('p2', 'draft', [teaser('')]),
      page('p3', 'published', [{ ...teaser(''), hidden: true }]),
      page('p4', 'published', [teaser('Head')]),
    ])
    try {
      const findings = await requiredGapFindings(db, root, model, {})
      expect(findings.map((f) => f.id)).toEqual(['data/required-gaps:pages'])
      expect(findings[0]?.message).toContain('1 live entry in "pages"')
      expect(findings[0]?.message).toContain('"Page p1" (p1, de): teaser › heading, teaser › row 2 › label')
      expect(findings[0]?.message).not.toContain('p2')
    } finally {
      db.close()
    }
  })

  it('names the block and row of a single collection with the block editor', async () => {
    const root = project()
    const db = await seeded(root, { id: 's1', title__de: 'Site' }, [])
    const types = {
      ...model.types,
      welcome: { kind: 'single', fields: { body: { type: 'json' } } },
      imprint: { kind: 'single', fields: { body: { type: 'json' } } },
    }
    try {
      for (const name of ['welcome', 'imprint']) {
        await db.ensureCollection(name, { body: 'json' })
        await db.createOne(name, { id: name, body: [teaser('', '')] })
      }
      const findings = await requiredGapFindings(
        db,
        root,
        { ...model, types },
        { ...collectionsUi, welcome: { editor: 'blocks' } },
      )
      expect(findings.map((f) => f.id)).toEqual(['data/required-gaps:welcome'])
      expect(findings[0]?.message).toContain('(welcome): teaser › heading, teaser › row 2 › label')
    } finally {
      db.close()
    }
  })

  it('reads a collection with a field of a declared type and one of a type of the layer', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'))
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { stamp: { storage: "json", schema: { type: ["object", "null"] } } };\n',
    )
    const typed = {
      ...model,
      types: {
        settings: {
          kind: 'single',
          fields: {
            ...model.types.settings.fields,
            stamp: { type: 'stamp', required: true },
            opens: { type: 'time', required: true },
          },
        },
      },
    }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('settings', {
        title__de: 'string',
        title__en: 'string',
        tags: 'json',
        stamp: 'json',
        opens: 'string',
      })
      await db.createOne('settings', { id: 's1', title__de: 'Tides' })
      const findings = await requiredGapFindings(db, root, typed, collectionsUi)
      expect(findings.map((f) => f.id)).toEqual(['data/required-gaps:settings'])
      expect(findings[0]?.message).toContain('(s1, de): stamp, opens')
    } finally {
      db.close()
    }
  })

  it('counts the entries beyond the first ten', async () => {
    const root = project()
    const db = await seeded(
      root,
      { id: 's1', title__de: 'Site' },
      Array.from({ length: 12 }, (_, i) => page(`p${String(i).padStart(2, '0')}`, 'published', [teaser('')])),
    )
    try {
      expect((await requiredGapFindings(db, root, model, {}))[0]?.message).toMatch(/^12 live entries .*and 2 more$/)
    } finally {
      db.close()
    }
  })

  it('judges a translation whose required fields hold something, an empty title included', async () => {
    const root = project()
    const shared = {
      ...model,
      types: {
        pages: {
          kind: 'multi',
          fields: {
            ...model.types.pages.fields,
            status: { type: 'enum', options: ['draft', 'published'], required: true },
          },
        },
      },
    }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('pages', {
        slug__de: 'string',
        slug__en: 'string',
        title__de: 'string',
        title__en: 'string',
        body__de: 'json',
        body__en: 'json',
        status: 'string',
      })
      await db.createOne('pages', {
        id: 'p1',
        slug__de: 'p1',
        title__de: 'Page',
        body__de: [teaser('Head')],
        slug__en: 'p1-en',
        title__en: '',
        body__en: [teaser('')],
        status: 'published',
      })
      expect((await requiredGapFindings(db, root, shared, {}))[0]?.message).toContain(
        '(p1, en): title, teaser › heading',
      )
    } finally {
      db.close()
    }
  })

  it('judges a stored translation whose required title was emptied to null, not one that was only begun', async () => {
    const root = project()
    const shared = {
      ...model,
      types: {
        pages: {
          kind: 'multi',
          fields: {
            ...model.types.pages.fields,
            status: { type: 'enum', options: ['draft', 'published'], required: true },
          },
        },
      },
    }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('pages', {
        slug__de: 'string',
        slug__en: 'string',
        title__de: 'string',
        title__en: 'string',
        body__de: 'json',
        body__en: 'json',
        status: 'string',
        _changed__de: 'number',
        _changed__en: 'number',
      })
      const published = {
        slug__de: 'p1',
        title__de: 'Page',
        body__de: [teaser('Head')],
        body__en: [teaser('Head')],
        status: 'published',
      }
      await db.createOne('pages', { id: 'p1', ...published, slug__en: 'p1-en', _changed__en: 0 })
      await db.createOne('pages', { id: 'p2', ...published, slug__de: 'p2', slug__en: 'p2-en' })
      const [finding] = await requiredGapFindings(db, root, shared, {})
      expect(finding?.message).toContain('1 live entry')
      expect(finding?.message).toContain('(p1, en): title')
    } finally {
      db.close()
    }
  })

  it('judges every translation that holds all localized fields where none is required', async () => {
    const root = project()
    const cards = {
      locales: ['de', 'en'],
      defaultLocale: 'de',
      types: { team: { kind: 'multi', fields: { cards: { type: 'json', localized: true } } } },
    }
    const ui = {
      team: {
        fieldOverrides: {
          cards: { type: 'repeater', options: { fields: { name: { type: 'text', required: true } } } },
        },
      },
    }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('team', { cards__de: 'json', cards__en: 'json' })
      await db.createOne('team', { id: 't1', cards__de: [{ name: 'a' }], cards__en: [{ name: '' }] })
      await db.createOne('team', { id: 't2', cards__de: [{ name: 'a' }] })
      expect((await requiredGapFindings(db, root, cards, ui))[0]?.message).toContain(
        '1 live entry in "team" has empty required fields: (t1, en): cards › row 1 › name',
      )
    } finally {
      db.close()
    }
  })

  it('says why nothing was checked when the block schema cannot be built', async () => {
    const root = project()
    writeFileSync(
      join(root, 'app/blocks/Teaser.vue'),
      TEASER.replace('required: true }),', 'required: true, condition: { nope: true } }),'),
    )
    const db = await seeded(root, { id: 's1', title__de: 'Site' }, [])
    try {
      const findings = await requiredGapFindings(db, root, model, {})
      expect(findings.map((f) => [f.id, f.severity])).toEqual([['data/required-gaps:not-checked', 'warning']])
      expect(findings[0]?.message).toContain('not checked: ')
    } finally {
      db.close()
    }
  })
})
