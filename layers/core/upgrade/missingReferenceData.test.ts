import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { missingReferenceFindings } from './missingReferenceData'
import { docsAnchor } from './ruleHelpers'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const model = {
  locales: ['de', 'en'],
  types: {
    exhibits: {
      kind: 'multi',
      fields: {
        name: { type: 'text' },
        panels: { type: 'json' },
        notes: { type: 'json', localized: true },
        raw: { type: 'json' },
      },
    },
    offices: { kind: 'multi', fields: { name: { type: 'text' } } },
    settings: { kind: 'single', fields: { navigation: { type: 'json' } } },
  },
}

const fields = {
  picture: { type: 'media' },
  office: { type: 'relation', relation: { collection: 'offices' } },
  other: { type: 'relation', relation: { collection: 'elsewhere' } },
  steps: {
    type: 'repeater',
    options: {
      fields: {
        files: { type: 'media', options: { multiple: true } },
        offices: { type: 'relation', relation: { collection: 'offices', many: true } },
      },
    },
  },
}
const repeater = { type: 'repeater', options: { fields } }
const collectionsUi = {
  exhibits: { fieldOverrides: { panels: repeater, notes: repeater } },
  settings: { fieldOverrides: { navigation: repeater } },
}

describe('files and entries stored content points at', () => {
  let root: string
  let db: ReturnType<typeof createPersistenceSqlite>

  beforeEach(async () => {
    root = tempDir('kestrel-missing-references-')
    db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    await db.ensureCollection('exhibits', {
      name: 'string',
      panels: 'json',
      notes__de: 'json',
      notes__en: 'json',
      raw: 'json',
    })
    await db.ensureCollection('offices', { name: 'string' })
    await db.ensureCollection('settings', { navigation: 'json' })
    await db.ensureCollection('media_items', { contentType: 'string', status: 'string' })
    await db.createOne('media_items', { id: 'file', contentType: 'image/png' })
    await db.createOne('offices', { id: 'office', name: 'Archive' })
  })

  afterEach(() => {
    db.close()
    rmSync(root, { recursive: true, force: true })
  })

  it('reports each row field whose file or entry does not exist, naming the documents and languages', async () => {
    await db.createOne('exhibits', {
      id: 'e1',
      panels: [{ picture: 'file', office: 'office' }, { picture: 'gone' }, { picture: 'gone-too' }],
    })
    await db.createOne('exhibits', {
      id: 'e2',
      panels: [{ steps: [{ files: ['file', 'gone'], offices: ['office', 'closed'] }] }],
      notes__en: [{ office: 'closed' }],
    })
    const findings = await missingReferenceFindings(db, root, model, collectionsUi)
    expect(findings.map((f) => [f.id, f.severity, f.tier, f.where.path, f.message])).toEqual([
      [
        'data/missing-reference:exhibits.panels (picture)',
        'warning',
        'data',
        'exhibits.panels',
        '2 stored reference(s) in "exhibits.panels (picture)" point at a file that is in the trash or does not exist: e1',
      ],
      [
        'data/missing-reference:exhibits.panels (steps.files)',
        'warning',
        'data',
        'exhibits.panels',
        '1 stored reference(s) in "exhibits.panels (steps.files)" point at a file that is in the trash or does not exist: e2',
      ],
      [
        'data/missing-reference:exhibits.panels (steps.offices)',
        'warning',
        'data',
        'exhibits.panels',
        '1 stored reference(s) in "exhibits.panels (steps.offices)" point at an entry of "offices" that does not exist: e2',
      ],
      [
        'data/missing-reference:exhibits.notes (office)',
        'warning',
        'data',
        'exhibits.notes',
        '1 stored reference(s) in "exhibits.notes (office)" point at an entry of "offices" that does not exist: e2 (en)',
      ],
    ])
    expect(findings[0]?.docs).toBe(docsAnchor('field-bounds-and-media-types'))
  })

  it('finds nothing for existing targets, a target the model does not have, empty values and a field that is no repeater', async () => {
    await db.createOne('exhibits', {
      id: 'e1',
      panels: [{ picture: 'file', office: 'office', other: 'gone' }, { picture: null, office: '' }, 'text'],
      raw: [{ picture: 'gone' }],
    })
    await db.createOne('settings', { id: 'settings', navigation: [{ picture: 'gone' }] })
    expect(await missingReferenceFindings(db, root, model, collectionsUi)).toEqual([])
    expect(await missingReferenceFindings(db, root, model, undefined)).toEqual([])
  })

  it('counts a file in the trash as missing', async () => {
    await db.createOne('media_items', { id: 'binned', contentType: 'image/png', status: 'trashed' })
    await db.createOne('exhibits', { id: 'e1', panels: [{ picture: 'binned' }] })
    expect((await missingReferenceFindings(db, root, model, collectionsUi)).map((f) => f.id)).toEqual([
      'data/missing-reference:exhibits.panels (picture)',
    ])
  })

  const HERO = `<script setup lang="ts">
defineProps({ image: mediaField({ label: 'Image' }), slides: repeaterField({ label: 'Slides', fields: { office: relationField({ label: 'Office', collection: 'offices' }) } }) })
defineBlock({ label: 'Hero', slots: ['default'] })
</script>

<template><section><slot /></section></template>
`
  const CARD = `export default { card: { storage: "json", schema: { type: "object", properties: { cover: { type: "string", "x-kestrel-ref": "media" } } } } };\n`

  function write(file: string, content: string): void {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }

  const pages = {
    locales: ['de', 'en'],
    types: {
      pages: {
        kind: 'multi',
        fields: {
          cover: { type: 'ref', to: 'media' },
          office: { type: 'ref', to: 'offices' },
          files: { type: 'json' },
          logo: { type: 'json' },
          stamp: { type: 'text' },
          teaser: { type: 'card' },
          panels: { type: 'json' },
          body: { type: 'json', localized: true },
        },
      },
      offices: { kind: 'multi', fields: { name: { type: 'text' } } },
    },
  }
  const pagesUi = {
    pages: {
      fieldOverrides: {
        files: { type: 'media', options: { multiple: true } },
        logo: { type: 'media' },
        stamp: { type: 'media' },
        panels: { type: 'repeater', options: { fields: { card: { type: 'card' } } } },
      },
    },
  }

  async function storePage(): Promise<void> {
    await db.ensureCollection('pages', {
      cover: 'string',
      office: 'string',
      files: 'json',
      logo: 'json',
      stamp: 'string',
      teaser: 'json',
      panels: 'json',
      body__de: 'json',
      body__en: 'json',
    })
    await db.createOne('pages', {
      id: 'p1',
      cover: 'gone',
      office: 'closed',
      files: ['file', 'gone'],
      logo: 'gone',
      stamp: 'gone',
      teaser: { cover: 'gone' },
      panels: [{ card: { cover: 'gone' } }],
      body__en: [
        {
          type: 'hero',
          props: {},
          slots: {
            default: [{ type: 'hero', props: { image: 'gone', slides: [{ office: 'closed' }, { office: 'office' }] } }],
          },
        },
      ],
    })
  }

  it('reports the fields of an entry, fields of a declared type and the props of blocks', async () => {
    write('app/blocks/Hero.vue', HERO)
    write('shared/field-types.ts', CARD)
    await storePage()
    const findings = await missingReferenceFindings(db, root, pages, pagesUi)
    expect(findings.map((f) => f.id.replace('data/missing-reference:', ''))).toEqual([
      'pages.cover',
      'pages.office',
      'pages.files',
      'pages.logo',
      'pages.stamp',
      'pages.teaser (cover)',
      'pages.panels (card.cover)',
      'pages.body (hero.image)',
      'pages.body (hero.slides.office)',
    ])
    expect(findings.at(-1)?.message).toBe(
      '1 stored reference(s) in "pages.body (hero.slides.office)" point at an entry of "offices" that does not exist: p1 (en)',
    )
  })

  it('says that page bodies and declared types were not read when the blocks cannot be loaded, and still reports the other fields', async () => {
    write('shared/field-types.ts', 'export default { oops')
    await storePage()
    const findings = await missingReferenceFindings(db, root, pages, pagesUi)
    expect(findings.map((f) => f.id.replace('data/missing-reference:', ''))).toEqual([
      'pages.cover',
      'pages.office',
      'pages.files',
      'pages.logo',
      'pages.stamp',
      'not-checked',
    ])
    expect(findings.at(-1)?.message).toContain('were not looked up')
  })
})
