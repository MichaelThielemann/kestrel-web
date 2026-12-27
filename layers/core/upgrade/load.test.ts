import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { checkBlockLock, loadDataModel } from './load'
import { BLOCK_LOCK_FILE, blockLockOf, renderBlockLock } from '../modules/blocks/lock'
import type { SerializedBlock } from '../app/types/kestrel'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), '__fixtures__')

describe('loadDataModel', () => {
  it("reads shared/model.ts's contentModel: every field's localized flag and stored type, and the project's locales", async () => {
    const model = await loadDataModel(resolve(FIXTURES, 'site-3.0'))
    expect(model?.locales).toEqual(['en', 'de'])
    expect(model?.types.pages?.fields.title).toEqual({ localized: true, type: 'string', text: true, required: true })
    expect(model?.types.pages?.fields.slug).toEqual({ localized: true, type: 'string', slug: true, required: true })
    expect(model?.types.pages?.fields.parent).toEqual({ localized: false, type: 'string', reference: true })
    expect(model?.types.redirects?.fields.rules).toEqual({ localized: false, type: 'json' })
  })

  it('gives each field the type content-default stores it as, and none to a field of a type it does not know', async () => {
    const root = tempDir('kestrel-data-model-')
    try {
      mkdirSync(join(root, 'shared'))
      const types = {
        events: {
          kind: 'multi',
          fields: {
            starts: { type: 'date' },
            seats: { type: 'number' },
            open: { type: 'boolean' },
            notes: { type: 'richtext', localized: true },
            odd: { type: 'colour' },
          },
        },
      }
      writeFileSync(
        join(root, 'shared', 'model.ts'),
        `export const contentModel = ${JSON.stringify({ locales: ['en'], defaultLocale: 'en', types })};\n`,
      )
      const model = await loadDataModel(root)
      expect(model?.types.events?.fields).toEqual({
        starts: { localized: false, type: 'number' },
        seats: { localized: false, type: 'number' },
        open: { localized: false, type: 'boolean' },
        notes: { localized: true, type: 'string', text: true, richtext: true },
        odd: { localized: false },
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('marks every field stored as a reference as one, by shorthand or through a type of the project too', async () => {
    const root = tempDir('kestrel-data-model-')
    try {
      mkdirSync(join(root, 'shared'))
      const types = {
        settings: {
          kind: 'single',
          fields: {
            logo: { type: 'ref', to: 'media' },
            partner: { type: 'partner', to: 'pages' },
            short: 'ref',
            title: { type: 'text' },
          },
        },
      }
      writeFileSync(
        join(root, 'shared', 'model.ts'),
        `export const contentModel = ${JSON.stringify({ locales: ['en'], defaultLocale: 'en', types })};\n`,
      )
      writeFileSync(
        join(root, 'shared', 'field-types.ts'),
        `export default { partner: { storage: "ref", schema: { type: "string" } } };\n`,
      )
      const model = await loadDataModel(root)
      for (const field of ['logo', 'partner', 'short'])
        expect(model?.types.settings?.fields[field], field).toMatchObject({ reference: true })
      expect(model?.types.settings?.fields.title).not.toHaveProperty('reference')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('gives a field written as its type name the type the object form gets', async () => {
    const root = tempDir('kestrel-data-model-')
    try {
      mkdirSync(join(root, 'shared'))
      const types = { events: { kind: 'multi', fields: { starts: 'date', body: 'json' } } }
      writeFileSync(
        join(root, 'shared', 'model.ts'),
        `export const contentModel = ${JSON.stringify({ locales: ['en'], defaultLocale: 'en', types })};\n`,
      )
      const model = await loadDataModel(root)
      expect(model?.types.events?.fields).toEqual({
        starts: { localized: false, type: 'number' },
        body: { localized: false, type: 'json' },
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('marks every field stored as a slug as one, by shorthand or through a type of the project too', async () => {
    const root = tempDir('kestrel-data-model-')
    try {
      mkdirSync(join(root, 'shared'))
      const types = {
        pages: { kind: 'multi', fields: { short: 'slug', handle: { type: 'handle' }, title: { type: 'text' } } },
      }
      writeFileSync(
        join(root, 'shared', 'model.ts'),
        `export const contentModel = ${JSON.stringify({ locales: ['en'], defaultLocale: 'en', types })};\n`,
      )
      writeFileSync(
        join(root, 'shared', 'field-types.ts'),
        `export default { handle: { storage: "slug", schema: { type: "string" } } };\n`,
      )
      const model = await loadDataModel(root)
      expect(model?.types.pages?.fields.short).toMatchObject({ slug: true })
      expect(model?.types.pages?.fields.handle).toMatchObject({ slug: true })
      expect(model?.types.pages?.fields.title).not.toHaveProperty('slug')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('marks every field stored as rich text as one, by shorthand or through a type of the project too', async () => {
    const root = tempDir('kestrel-data-model-')
    try {
      mkdirSync(join(root, 'shared'))
      const types = {
        pages: { kind: 'multi', fields: { intro: 'richtext', quote: { type: 'quote' }, title: { type: 'text' } } },
      }
      writeFileSync(
        join(root, 'shared', 'model.ts'),
        `export const contentModel = ${JSON.stringify({ locales: ['en'], defaultLocale: 'en', types })};\n`,
      )
      writeFileSync(
        join(root, 'shared', 'field-types.ts'),
        `export default { quote: { storage: "richtext", schema: { type: "string" } } };\n`,
      )
      const fields = (await loadDataModel(root))?.types.pages?.fields ?? {}
      expect(Object.keys(fields).filter((name) => fields[name]?.richtext === true)).toEqual(['intro', 'quote'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('marks every field stored as a text as one, by shorthand or through a type of the project too, and every required one', async () => {
    const root = tempDir('kestrel-data-model-')
    try {
      mkdirSync(join(root, 'shared'))
      const types = {
        pages: {
          kind: 'multi',
          fields: {
            title: { type: 'text', required: true },
            short: 'text',
            note: { type: 'richtext' },
            motto: { type: 'motto' },
            slug: { type: 'slug', required: true },
            kind: { type: 'enum', options: ['a'] },
          },
        },
      }
      writeFileSync(
        join(root, 'shared', 'model.ts'),
        `export const contentModel = ${JSON.stringify({ locales: ['en'], defaultLocale: 'en', types })};\n`,
      )
      writeFileSync(
        join(root, 'shared', 'field-types.ts'),
        `export default { motto: { storage: "text", schema: { type: "string" } } };\n`,
      )
      const fields = (await loadDataModel(root))?.types.pages?.fields ?? {}
      expect(Object.keys(fields).filter((field) => fields[field]?.text === true)).toEqual([
        'title',
        'short',
        'note',
        'motto',
      ])
      expect(Object.keys(fields).filter((field) => fields[field]?.required === true)).toEqual(['title', 'slug'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('returns undefined when the project has no shared/model.ts', async () => {
    const model = await loadDataModel(resolve(FIXTURES, 'does-not-exist'))
    expect(model).toBeUndefined()
  })

  it('sets file to shared/model.ts under the root it was called with, not a scratch path', async () => {
    const root = resolve(FIXTURES, 'site-3.0')
    const model = await loadDataModel(root)
    expect(model?.file).toBe(resolve(root, 'shared', 'model.ts'))
  })

  it('names every routed collection with the live status of its workflow, and the default locale', async () => {
    const model = await loadDataModel(resolve(FIXTURES, 'site-3.0'))
    expect(model?.routes).toEqual({
      pages: { slugField: 'slug', parentField: 'parent', liveWhen: { status: 'published' } },
    })
    expect(model?.mounts).toBeUndefined()
    expect(model?.defaultLocale).toBe('en')
  })
})

describe('checkBlockLock', () => {
  const hero: SerializedBlock = { name: 'hero', fields: { title: { type: 'text', required: false, unique: false } } }
  const teaser: SerializedBlock = {
    name: 'teaser',
    fields: { text: { type: 'richtext', required: false, unique: false } },
  }
  const block = (title: string): string =>
    `<script setup lang="ts">\ndefineProps({ ${title}: textField({}) })\ndefineBlock({ label: "${title}" })\n</script>\n<template><section /></template>\n`

  function project(nuxtConfig: string, lockedWith: SerializedBlock[], files: Record<string, string> = {}): string {
    const root = tempDir('kestrel-block-lock-check-')
    mkdirSync(join(root, 'app', 'blocks'), { recursive: true })
    mkdirSync(join(root, 'schemas'))
    writeFileSync(join(root, 'nuxt.config.ts'), nuxtConfig)
    writeFileSync(join(root, 'app', 'blocks', 'Hero.vue'), block('title'))
    writeFileSync(join(root, BLOCK_LOCK_FILE), renderBlockLock(blockLockOf(lockedWith, [])))
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), text)
    }
    return root
  }

  it('reports a block the lock knows and the project no longer has as an error', async () => {
    const root = project('export default {};\n', [hero, teaser])
    try {
      const issues: { file: string; message: string }[] = []
      const found = await checkBlockLock(root, {}, issues)
      expect(issues).toEqual([])
      expect(found.warnings).toEqual([])
      expect(found.errors).toEqual([expect.stringContaining('block "teaser" was removed')])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reads the migrations from the directory the nuxt config names, as the build does', async () => {
    const root = project('export default { kestrel: { migrationsDir: "db/changes" } };\n', [hero, teaser], {
      'db/changes/2026-02-01-drop-teaser.ts': 'export default {};\n',
    })
    try {
      const found = await checkBlockLock(root, {}, [])
      expect(found.errors).toEqual([])
      expect(found.warnings).toEqual([expect.stringContaining('2026-02-01-drop-teaser.ts')])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('does not take a migration in the default directory when the config names another', async () => {
    const root = project('export default { kestrel: { migrationsDir: "db/changes" } };\n', [hero, teaser], {
      'migrations/2026-02-01-drop-teaser.ts': 'export default {};\n',
    })
    try {
      const found = await checkBlockLock(root, {}, [])
      expect(found.errors).toHaveLength(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reports a check that cannot run as an issue instead of passing', async () => {
    const root = project('const dir = String(1);\nexport default { kestrel: { migrationsDir: dir } };\n', [
      hero,
      teaser,
    ])
    try {
      const issues: { file: string; message: string }[] = []
      const found = await checkBlockLock(root, {}, issues)
      expect(found).toEqual({ errors: [], warnings: [] })
      expect(issues.map((issue) => issue.file)).toEqual([BLOCK_LOCK_FILE])
      expect(issues[0]?.message).toContain('migrationsDir')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('checks nothing for a project without a lock file', async () => {
    const root = tempDir('kestrel-block-lock-none-')
    try {
      const issues: { file: string; message: string }[] = []
      expect(await checkBlockLock(root, {}, issues)).toEqual({ errors: [], warnings: [] })
      expect(issues).toEqual([])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
