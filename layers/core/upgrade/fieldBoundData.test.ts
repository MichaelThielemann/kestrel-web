import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { fieldBoundFindings } from './fieldBoundData'
import { linkDataFindings } from './linkData'
import { mediaTypeFindings } from './mediaTypeData'
import { docsAnchor } from './ruleHelpers'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const GALLERY = `<script setup lang="ts">
defineProps({
  poster: mediaField({ label: 'Poster', accept: 'image' }),
  clips: mediaField({ label: 'Clips', multiple: true, accept: ['video/*'] }),
  anything: mediaField({ label: 'Anything' }),
  rows: repeaterField({ label: 'Rows', fields: { icon: mediaField({ label: 'Icon', accept: 'image' }) } }),
})
defineBlock({ label: 'Gallery', slots: ['default'] })
</script>

<template><section><slot /></section></template>
`

const model = {
  locales: ['de', 'en'],
  defaultLocale: 'de',
  types: {
    pages: {
      kind: 'multi',
      fields: {
        slug: { type: 'slug', localized: true },
        title: { type: 'text', localized: true },
        score: { type: 'number' },
        tags: { type: 'json' },
        files: { type: 'json' },
        body: { type: 'json', localized: true },
        cover: { type: 'ref', to: 'media' },
        clip: { type: 'ref', to: 'media' },
      },
    },
  },
}

const collectionsUi = {
  pages: {
    fieldOverrides: {
      title: { options: { maxLength: 5 } },
      score: { options: { min: 1, max: 10 } },
      tags: { type: 'repeater', options: { max: 2, fields: {} } },
      clip: { options: { accept: ['video/*'] } },
      files: { type: 'media', options: { multiple: true, accept: 'image' } },
    },
  },
}

function project(): string {
  const root = tempDir('kestrel-field-bounds-')
  dirs.push(root)
  for (const [file, content] of Object.entries({ 'app/blocks/Gallery.vue': GALLERY })) {
    mkdirSync(dirname(join(root, file)), { recursive: true })
    writeFileSync(join(root, file), content)
  }
  return root
}

async function seeded(root: string, pages: Array<Record<string, unknown>>) {
  const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
  await db.ensureCollection('pages', {
    slug__de: 'string',
    slug__en: 'string',
    title__de: 'string',
    title__en: 'string',
    score: 'number',
    tags: 'json',
    files: 'json',
    body__de: 'json',
    body__en: 'json',
    cover: 'string',
    clip: 'string',
  })
  await db.ensureCollection('media_items', { contentType: 'string', key: 'string' })
  for (const [id, contentType] of [
    ['img', 'image/png'],
    ['pdf', 'application/pdf'],
    ['vid', 'video/mp4'],
  ] as const)
    await db.createOne('media_items', { id, contentType, key: id })
  for (const page of pages) await db.createOne('pages', page)
  return db
}

describe('stored collection values checked against their declared bounds', () => {
  it('reports text, number and list values outside the bound, per field with the documents and locales, as a warning', async () => {
    const root = project()
    const db = await seeded(root, [
      { id: 'p1', title__de: 'short', title__en: 'far too long', score: 4, tags: [{}, {}] },
      { id: 'p2', title__de: 'much too long', score: 11, tags: [{}, {}, {}] },
      { id: 'p3', title__de: 'ok', score: 0, tags: [] },
    ])
    try {
      const findings = await fieldBoundFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => [f.id, f.severity, f.tier, f.where.path])).toEqual([
        ['data/field-bounds:pages.title', 'warning', 'data', 'pages.title'],
        ['data/field-bounds:pages.score', 'warning', 'data', 'pages.score'],
        ['data/field-bounds:pages.tags', 'warning', 'data', 'pages.tags'],
      ])
      expect(findings[0]?.message).toBe(
        '2 stored value(s) in "pages.title" are outside what the field declares (must NOT have more than 5 characters): p2 (de), p1 (en)',
      )
      expect(findings[1]?.message).toBe(
        '2 stored value(s) in "pages.score" are outside what the field declares (must be <= 10; must be >= 1): p2, p3',
      )
      expect(findings[2]?.message).toBe(
        '1 stored value(s) in "pages.tags" are outside what the field declares (must NOT have more than 2 items): p2',
      )
      expect(findings[0]?.docs).toBe(docsAnchor('field-bounds-and-media-types'))
    } finally {
      db.close()
    }
  })

  it('names the rule a stored value breaks, an empty value breaking none', async () => {
    const root = project()
    const db = await seeded(root, [
      { id: 'p1', title__de: 'a@b.de', title__en: '' },
      { id: 'p2', title__de: 'nobody' },
      { id: 'p3', title__de: '   ' },
    ])
    try {
      const findings = await fieldBoundFindings(db, root, model, {
        pages: { fieldOverrides: { title: { options: { rules: ['noEmptyContent', 'email'] } } } },
      })
      expect(findings.map((f) => f.id)).toEqual(['data/field-bounds:pages.title'])
      expect(findings[0]?.message).toContain('2 stored value(s) in "pages.title"')
      expect(findings[0]?.message).toContain('(rule noEmptyContent)')
      expect(findings[0]?.message).toContain('(rule email)')
    } finally {
      db.close()
    }
  })

  it('finds nothing when every value is within its bound or no field declares one', async () => {
    const root = project()
    const db = await seeded(root, [{ id: 'p1', title__de: 'short', title__en: '', score: 5, tags: [{}] }])
    try {
      expect(await fieldBoundFindings(db, root, model, collectionsUi)).toEqual([])
      expect(await fieldBoundFindings(db, root, model, {})).toEqual([])
    } finally {
      db.close()
    }
  })

  it('reports a value below the least one, a fraction and more decimal places than the field takes, each with what is broken', async () => {
    const root = project()
    const least = {
      pages: {
        fieldOverrides: {
          title: { options: { minLength: 3 } },
          tags: { type: 'repeater', options: { min: 2, fields: {} } },
          files: { type: 'media', options: { multiple: true, min: 2 } },
        },
      },
    }
    const db = await seeded(root, [
      { id: 'p1', title__de: 'ab', title__en: '', score: 1.5, tags: [{}], files: ['img'] },
      { id: 'p2', title__de: 'abc', score: 2, tags: [], files: [] },
    ])
    try {
      const said = async (ui: Record<string, unknown>) =>
        (await fieldBoundFindings(db, root, model, ui)).map((f) => f.message)
      expect(await said(least)).toEqual([
        '1 stored value(s) in "pages.title" are outside what the field declares (must NOT have fewer than 3 characters): p1 (de)',
        '1 stored value(s) in "pages.score" are outside what the field declares (must be integer): p1',
        '1 stored value(s) in "pages.tags" are outside what the field declares (must NOT have fewer than 2 items): p1',
        '1 stored value(s) in "pages.files" are outside what the field declares (must NOT have fewer than 2 items): p1',
      ])
      expect(await said({ pages: { fieldOverrides: { score: { options: { decimals: 0 } } } } })).toHaveLength(1)
      expect(await said({ pages: { fieldOverrides: { score: { options: { integer: false } } } } })).toEqual([])
    } finally {
      db.close()
    }
  })

  it('reports a value of a multiple choice that is not among its choices, with and without a bound', async () => {
    const root = project()
    const db = await seeded(root, [
      { id: 'p1', title__de: 'gone', tags: ['mild', 'gone'] },
      { id: 'p2', title__de: 'text', tags: 'mild' },
      { id: 'p3', title__de: 'fits', tags: ['hot', 'mild'] },
      { id: 'p4', title__de: 'empty', tags: [] },
    ])
    try {
      for (const bounds of [{}, { min: 2, max: 2 }]) {
        const picks = {
          pages: {
            fieldOverrides: {
              tags: {
                type: 'choice',
                options: { multiple: true, choices: [{ value: 'mild' }, { value: 'hot' }], ...bounds },
              },
            },
          },
        }
        const findings = await fieldBoundFindings(db, root, model, picks)
        expect(findings.map((finding) => finding.message)).toEqual([
          '2 stored value(s) in "pages.tags" are outside what the field declares (must be equal to one of the allowed values; must be array): p1, p2',
        ])
        expect(findings[0]?.suggestion).toMatch(
          /^correct the value of each document in the admin or in a migration before the update/,
        )
      }
    } finally {
      db.close()
    }
  })

  it('reports a value of a choice with one value that is not among its choices, an empty text included', async () => {
    const root = project()
    const db = await seeded(root, [
      { id: 'p1', title__de: 'gone', title__en: 'mild' },
      { id: 'p2', title__de: '', title__en: null },
      { id: 'p3', title__de: 'hot' },
    ])
    try {
      const findings = await fieldBoundFindings(db, root, model, {
        pages: {
          fieldOverrides: { title: { type: 'choice', options: { choices: [{ value: 'mild' }, { value: 'hot' }] } } },
        },
      })
      expect(findings.map((finding) => finding.message)).toEqual([
        '2 stored value(s) in "pages.title" are outside what the field declares (must be equal to one of the allowed values): p1 (de), p2 (de)',
      ])
    } finally {
      db.close()
    }
  })

  it('reports the rows a save refuses, per row field at any depth: a bound, a value of another type and a member no field declares', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { tone: { storage: "text", schema: { type: "string", pattern: "^#" } } };\n',
    )
    const fields = {
      label: { type: 'text', options: { maxLength: 3 } },
      tone: { type: 'tone' },
      steps: { type: 'repeater', options: { max: 1, fields: { size: { type: 'number', options: { min: 2 } } } } },
    }
    const shown = { pages: { fieldOverrides: { tags: { type: 'repeater', options: { fields } } } } }
    const db = await seeded(root, [
      { id: 'p1', tags: [{ label: 'long' }, { label: 'ok', steps: [{ size: 1 }] }, { label: 'longer' }] },
      { id: 'p2', tags: [{ label: 5, tone: 'red', steps: [{ size: 2 }, { size: 3 }] }, { old: true }] },
      { id: 'p3', tags: [{ label: '', tone: null, steps: [] }, {}] },
    ])
    try {
      const findings = await fieldBoundFindings(db, root, model, shown)
      expect(findings.map((f) => [f.id, f.where.path, f.message])).toEqual([
        [
          'data/field-bounds:pages.tags (label)',
          'pages.tags',
          '2 stored value(s) in "pages.tags (label)" are outside what the field declares (must NOT have more than 3 characters; must be string): p1, p2',
        ],
        [
          'data/field-bounds:pages.tags (steps.size)',
          'pages.tags',
          '1 stored value(s) in "pages.tags (steps.size)" are outside what the field declares (must be >= 2): p1',
        ],
        [
          'data/field-bounds:pages.tags (tone)',
          'pages.tags',
          '1 stored value(s) in "pages.tags (tone)" are outside what the field declares (must match pattern "^#"): p2',
        ],
        [
          'data/field-bounds:pages.tags (steps)',
          'pages.tags',
          '1 stored value(s) in "pages.tags (steps)" are outside what the field declares (must NOT have more than 1 items): p2',
        ],
        [
          'data/field-bounds:pages.tags',
          'pages.tags',
          '1 stored value(s) in "pages.tags" are outside what the field declares (unexpected property "old"): p2',
        ],
      ])
      expect(findings[0]?.suggestion).toMatch(
        /^correct the value of each document in the admin or in a migration before the update; [^.]*$/,
      )
      expect(findings.at(-1)?.suggestion).toMatch(
        /^rename the member in the stored rows, or drop it with omit\(\) from @michaelthielemann\/kestrel-migrations-default\/helpers, in a migration before the update; the admin asks before a save removes it/,
      )
    } finally {
      db.close()
    }
  })

  it('names rows with a value their field does not take in every language, apart from a refused link address the rule of link targets names', async () => {
    const root = project()
    const fields = { text: { type: 'richtext' }, target: { type: 'link' } }
    const rows = {
      type: 'repeater',
      options: { max: 3, fields: { ...fields, steps: { type: 'repeater', options: { fields } } } },
    }
    const exhibits = {
      locales: ['de', 'en'],
      types: {
        exhibits: { kind: 'multi', fields: { panels: { type: 'json' }, notes: { type: 'json', localized: true } } },
      },
    }
    const unsafe = { type: 'external', url: 'javascript:alert(1)' }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    try {
      await db.ensureCollection('exhibits', { panels: 'json', notes__de: 'json', notes__en: 'json' })
      await db.createOne('exhibits', { id: 'above', panels: [{}, {}, {}, {}] })
      await db.createOne('exhibits', { id: 'unsafe', panels: [{ target: unsafe }, { steps: [{ target: unsafe }] }] })
      await db.createOne('exhibits', { id: 'text', panels: [{ target: unsafe }, { steps: [{ text: ['Tide'] }] }] })
      await db.createOne('exhibits', {
        id: 'spaced',
        notes__de: [{ target: { type: 'external', url: ' https://example.org' } }],
      })
      await db.createOne('exhibits', { id: 'object', notes__en: { first: { text: 'Tide' } } })
      const findings = await fieldBoundFindings(db, root, exhibits, {
        exhibits: { fieldOverrides: { panels: rows, notes: rows } },
      })
      expect(findings.map((finding) => [finding.id, finding.message])).toEqual([
        [
          'data/field-bounds:exhibits.panels',
          '1 stored value(s) in "exhibits.panels" are outside what the field declares (must NOT have more than 3 items): above',
        ],
        [
          'data/field-bounds:exhibits.panels (steps.text)',
          '1 stored value(s) in "exhibits.panels (steps.text)" are outside what the field declares (must be string): text',
        ],
        [
          'data/field-bounds:exhibits.notes (target.url)',
          '1 stored value(s) in "exhibits.notes (target.url)" are outside what the field declares (must be an address that starts with http:, https:, mailto:, tel:, /, # or ?): spaced (de)',
        ],
        [
          'data/field-bounds:exhibits.notes',
          '1 stored value(s) in "exhibits.notes" are outside what the field declares (must be array): object (en)',
        ],
      ])
      expect((await linkDataFindings(db, exhibits)).map((finding) => finding.message)).toEqual([
        '3 stored link(s) in "exhibits.panels" point at a target other than http(s), mailto, tel or a site-relative path: text, unsafe',
      ])
    } finally {
      db.close()
    }
  })

  it('names the reason in a not-checked warning when the field types cannot be read, and still checks the other fields', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(join(root, 'shared', 'field-types.ts'), 'export default { oops')
    const db = await seeded(root, [{ id: 'p1', title__de: 'much too long' }])
    try {
      const findings = await fieldBoundFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.id)).toEqual(['data/field-bounds:pages.title', 'data/field-bounds:not-checked'])
      expect(findings[1]?.message).toContain('the fields of a declared type in stored rows were not checked: ')
      const unstated = {
        pages: {
          fieldOverrides: {
            tags: {
              type: 'repeater',
              options: {
                fields: { price: { type: 'text', required: true, condition: { field: 'kind', op: { gt: 'm' } } } },
              },
            },
          },
        },
      }
      const none = await fieldBoundFindings(db, root, model, unstated)
      expect(none.map((f) => f.id)).toEqual(['data/field-bounds:not-checked'])
      expect(none[0]?.message).toContain(
        'were not checked against what they declare: pages.tags: the required field "price" cannot be checked by the server',
      )
    } finally {
      db.close()
    }
  })
})

describe('stored values of a field of a declared type that the admin shows as another type', () => {
  it('are judged by that type as well, with the refused address no other rule lists', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { list: { storage: "json", schema: { type: ["array", "null"] } }, target: { storage: "json", schema: {} }, snippet: { storage: "richtext", schema: { type: "string", maxLength: 9 } } };\n',
    )
    const unsafe = { type: 'external', url: 'javascript:void(0)' }
    const db = await seeded(root, [
      { id: 'p1', tags: [{ target: unsafe }], files: unsafe },
      { id: 'p2', title__de: '<p>Tide</p>', tags: [{ target: null }], files: { type: 'external', url: '/tides' } },
    ])
    const tags = { type: 'repeater', options: { fields: { target: { type: 'link' } } } }
    const typed = {
      ...model,
      types: {
        pages: {
          ...model.types.pages,
          fields: { ...model.types.pages.fields, tags: { type: 'list' }, files: { type: 'target' } },
        },
      },
    }
    try {
      const findings = await fieldBoundFindings(db, root, typed, {
        pages: { fieldOverrides: { tags, files: { type: 'link' } } },
      })
      expect(findings.map(({ id }) => id)).toEqual([
        'data/field-bounds:pages.tags (target.url)',
        'data/field-bounds:pages.files (url)',
      ])
      expect(findings.every(({ message }) => message.endsWith(': p1'))).toBe(true)
      expect(await fieldBoundFindings(db, root, model, { pages: { fieldOverrides: { tags } } })).toEqual([])
      expect(
        (await fieldBoundFindings(db, root, model, { pages: { fieldOverrides: { title: { type: 'snippet' } } } })).map(
          ({ id }) => id,
        ),
      ).toEqual(['data/field-bounds:pages.title'])
    } finally {
      db.close()
    }
  })
})

describe('stored values of a field of a declared type outside the bounds of the type it is shown as', () => {
  it('are named per field, text, number and list', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { code: { storage: "text", schema: { type: "string" } }, amount: { storage: "number", schema: { type: "number" } }, list: { storage: "json", schema: { type: ["array", "null"] } } };\n',
    )
    const db = await seeded(root, [
      { id: 'p1', title__de: 'too long', score: 11, tags: [{}, {}, {}] },
      { id: 'p2', title__de: 'ok', score: 2, tags: [] },
    ])
    const typed = {
      ...model,
      types: {
        pages: {
          ...model.types.pages,
          fields: {
            ...model.types.pages.fields,
            title: { type: 'code', localized: true },
            score: { type: 'amount' },
            tags: { type: 'list' },
          },
        },
      },
    }
    const shown = {
      pages: {
        fieldOverrides: {
          title: { type: 'text', options: { maxLength: 5 } },
          score: { type: 'number', options: { max: 10 } },
          tags: { type: 'repeater', options: { max: 2, fields: {} } },
        },
      },
    }
    try {
      const findings = await fieldBoundFindings(db, root, typed, shown)
      expect(
        findings.map(({ id, message }) => [id, message.endsWith(': p1 (de)') || message.endsWith(': p1')]),
      ).toEqual([
        ['data/field-bounds:pages.title', true],
        ['data/field-bounds:pages.score', true],
        ['data/field-bounds:pages.tags', true],
      ])
    } finally {
      db.close()
    }
  })
})

describe('stored file references checked against the accept of their field', () => {
  it('reports a collection ref field and block props that hold a file of another type, naming the documents', async () => {
    const root = project()
    const gallery = (props: Record<string, unknown>) => ({ type: 'gallery', props })
    const db = await seeded(root, [
      {
        id: 'p1',
        cover: 'pdf',
        clip: 'vid',
        files: ['img', 'pdf'],
        body__de: [gallery({ poster: 'pdf', clips: ['vid', 'img'], anything: 'pdf' })],
      },
      {
        id: 'p2',
        cover: 'img',
        clip: 'img',
        body__de: [gallery({ poster: 'img', clips: ['vid'], rows: [{ icon: 'img' }, { icon: 'pdf' }] })],
        body__en: [{ type: 'gallery', props: {}, slots: { default: [gallery({ poster: 'pdf' })] } }],
      },
    ])
    try {
      const findings = await mediaTypeFindings(db, root, model, collectionsUi)
      const byKey = Object.fromEntries(findings.map((f) => [f.id, f]))
      expect(Object.keys(byKey).sort()).toEqual([
        'data/media-type:pages.body (gallery.clips)',
        'data/media-type:pages.body (gallery.poster)',
        'data/media-type:pages.body (gallery.rows.icon)',
        'data/media-type:pages.clip',
        'data/media-type:pages.cover',
        'data/media-type:pages.files',
      ])
      expect(byKey['data/media-type:pages.cover']?.message).toContain('accepts image/*')
      expect(byKey['data/media-type:pages.cover']?.message).toContain('p1')
      expect(byKey['data/media-type:pages.clip']?.message).toContain('accepts video/*')
      expect(byKey['data/media-type:pages.clip']?.message).toContain('p2')
      expect(byKey['data/media-type:pages.body (gallery.poster)']?.message).toContain('p1 (de), p2 (en)')
      expect(byKey['data/media-type:pages.body (gallery.poster)']?.where.path).toBe('pages.body')
      expect(byKey['data/media-type:pages.body (gallery.clips)']?.message).toContain('p1 (de)')
      expect(byKey['data/media-type:pages.body (gallery.rows.icon)']?.message).toContain('p2 (de)')
      expect(findings.every((f) => f.severity === 'warning' && f.tier === 'data' && f.rule === 'data/media-type')).toBe(
        true,
      )
    } finally {
      db.close()
    }
  })

  it("reports a file of another type in the rows of a collection's repeater, at any depth and in every language", async () => {
    const root = project()
    const rows = {
      icon: { type: 'media', options: { accept: 'image' } },
      any: { type: 'media' },
      steps: {
        type: 'repeater',
        options: { fields: { clips: { type: 'media', options: { multiple: true, accept: ['video/*'] } } } },
      },
    }
    const shown = {
      pages: {
        fieldOverrides: {
          cover: { options: { accept: 'any' } },
          tags: { type: 'repeater', options: { fields: rows } },
          title: { type: 'repeater', options: { fields: rows } },
        },
      },
    }
    const typed = {
      ...model,
      types: {
        pages: {
          ...model.types.pages,
          fields: { ...model.types.pages.fields, title: { type: 'json', localized: true } },
        },
      },
    }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    await db.ensureCollection('pages', {
      title__de: 'json',
      title__en: 'json',
      tags: 'json',
      body__de: 'json',
      body__en: 'json',
      cover: 'string',
      clip: 'string',
    })
    await db.ensureCollection('media_items', { contentType: 'string', key: 'string' })
    for (const [id, contentType] of [
      ['img', 'image/png'],
      ['pdf', 'application/pdf'],
      ['vid', 'video/mp4'],
    ] as const)
      await db.createOne('media_items', { id, contentType, key: id })
    await db.createOne('pages', {
      id: 'p1',
      tags: [
        { icon: 'img', any: 'pdf' },
        { icon: 'pdf', steps: [{ clips: ['vid'] }, { clips: ['vid', 'img'] }] },
      ],
    })
    await db.createOne('pages', { id: 'p2', tags: [{ icon: 'gone' }], title__en: [{ icon: 'vid' }] })
    try {
      const findings = await mediaTypeFindings(db, root, typed, shown)
      expect(findings.map((f) => [f.id, f.where.path, f.message])).toEqual([
        [
          'data/media-type:pages.title (icon)',
          'pages.title',
          '1 stored file reference(s) in "pages.title (icon)" point at a file of a type the field does not accept (accepts image/*): p2 (en)',
        ],
        [
          'data/media-type:pages.tags (icon)',
          'pages.tags',
          '1 stored file reference(s) in "pages.tags (icon)" point at a file of a type the field does not accept (accepts image/*): p1',
        ],
        [
          'data/media-type:pages.tags (steps.clips)',
          'pages.tags',
          '1 stored file reference(s) in "pages.tags (steps.clips)" point at a file of a type the field does not accept (accepts video/*): p1',
        ],
      ])
    } finally {
      db.close()
    }
  })

  it('reports a file of another type in a field of a declared type, in the entry itself, in a row and in a block', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { card: { storage: "json", schema: { type: "object", properties: { cover: { type: "string", "x-kestrel-ref": "media", "x-kestrel-accept": ["image/*"] }, download: { type: "string", "x-kestrel-ref": "media", "x-kestrel-accept": ["application/pdf"] } } } } };\n',
    )
    const typed = {
      locales: ['de'],
      types: { pages: { kind: 'multi', fields: { teaser: { type: 'card' }, tags: { type: 'json' } } } },
    }
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    await db.ensureCollection('pages', { teaser: 'json', tags: 'json' })
    await db.ensureCollection('media_items', { contentType: 'string', key: 'string' })
    await db.createOne('media_items', { id: 'pdf', contentType: 'application/pdf', key: 'pdf' })
    await db.createOne('pages', {
      id: 'p1',
      teaser: { cover: 'pdf', download: 'pdf' },
      tags: [{ card: { download: 'pdf', cover: 'pdf' } }],
    })
    try {
      const findings = await mediaTypeFindings(db, root, typed, {
        pages: { fieldOverrides: { tags: { type: 'repeater', options: { fields: { card: { type: 'card' } } } } } },
      })
      expect(findings.map((f) => f.id)).toEqual([
        'data/media-type:pages.teaser (cover)',
        'data/media-type:pages.tags (card.cover)',
      ])
    } finally {
      db.close()
    }
  })

  it('names the reason in a not-checked warning when the blocks cannot be read, and still reports the fields', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(join(root, 'shared', 'field-types.ts'), 'export default { oops')
    const db = await seeded(root, [{ id: 'p1', cover: 'pdf' }])
    try {
      const findings = await mediaTypeFindings(db, root, model, collectionsUi)
      expect(findings.map((f) => f.id).sort()).toEqual(['data/media-type:not-checked', 'data/media-type:pages.cover'])
      expect(findings.find((f) => f.id.endsWith('not-checked'))?.message).toContain('were not checked')
    } finally {
      db.close()
    }
  })

  it('says that the server refuses a save only for a field whose files it checks, not for a declared type stored as text', async () => {
    const root = project()
    mkdirSync(join(root, 'shared'), { recursive: true })
    writeFileSync(
      join(root, 'shared', 'field-types.ts'),
      'export default { stamp: { storage: "text", schema: { type: "string", "x-kestrel-ref": "media", "x-kestrel-accept": ["image/*"] } } };\n',
    )
    const shown = {
      pages: {
        fieldOverrides: {
          title: { type: 'stamp' },
          tags: { type: 'media', options: { accept: 'image' } },
          files: collectionsUi.pages.fieldOverrides.files,
        },
      },
    }
    const db = await seeded(root, [
      {
        id: 'p1',
        title__de: 'pdf',
        cover: 'pdf',
        tags: 'pdf',
        files: ['pdf'],
        body__de: [{ type: 'gallery', props: { poster: 'pdf' } }],
      },
    ])
    try {
      const findings = await mediaTypeFindings(db, root, model, shown)
      expect(
        Object.fromEntries(
          findings.map((f) => [f.id.slice('data/media-type:'.length), /the server refuses/.test(f.suggestion ?? '')]),
        ),
      ).toEqual({
        'pages.title': false,
        'pages.cover': true,
        'pages.tags': true,
        'pages.files': true,
        'pages.body (gallery.poster)': true,
      })
    } finally {
      db.close()
    }
  })

  it('finds nothing when every file matches or the fields accept any file', async () => {
    const root = project()
    const db = await seeded(root, [
      {
        id: 'p1',
        cover: 'img',
        clip: 'vid',
        body__de: [{ type: 'gallery', props: { poster: 'img', clips: ['vid'], anything: 'pdf' } }],
      },
    ])
    try {
      expect(await mediaTypeFindings(db, root, model, collectionsUi)).toEqual([])
    } finally {
      db.close()
    }
  })

  it('answers nothing for a database without media', async () => {
    const root = project()
    const db = createPersistenceSqlite({ file: join(root, 'kestrel.db') }, { logger: silentLogger })
    try {
      expect(await mediaTypeFindings(db, root, model, collectionsUi)).toEqual([])
    } finally {
      db.close()
    }
  })
})
