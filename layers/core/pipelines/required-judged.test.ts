import { writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkPreset } from './checkPreset'
import { presetModuleConfig } from './config'
import { unjudgedPipelineWarnings } from './live-writes'
import type { CollectionModel, Feature } from './index'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const collections: Record<string, CollectionModel> = {
  settings: { kind: 'single', fields: { title: { type: 'text', required: true } } },
  pages: {
    kind: 'multi',
    fields: {
      slug: { type: 'slug', required: true },
      title: { type: 'text', required: true },
      body: { type: 'json' },
      status: { type: 'enum', options: ['draft', 'published'], required: true },
    },
  },
  team: {
    kind: 'multi',
    fields: { name: { type: 'text', required: true }, body: { type: 'json' }, contact: { type: 'contact' } },
  },
}
const features: readonly Feature[] = []
const dirs: string[] = []

afterEach(() => {
  vi.unstubAllEnvs()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const contactType = (schema: unknown) => ({
  contact: { storage: 'json' as const, schema: boundaryCast<Record<string, unknown>>(schema, 'json') },
})

function modules(extra: Record<string, unknown> = {}) {
  const root = tempDir('kestrel-required-judged-')
  dirs.push(root)
  vi.stubEnv('KESTREL_APP_ROOT', root)
  mkdirSync(join(root, 'schemas'))
  writeFileSync(
    join(root, 'schemas/team.body.json'),
    JSON.stringify(extra.body ?? { type: 'array', items: { type: 'object' } }),
  )
  return presetModuleConfig({
    dataDir: root,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: join(root, 'blobs') } },
    model: { locales: ['de'], defaultLocale: 'de', types: collections },
    features,
    fieldTypes: contactType(extra.fieldTypes ?? { type: 'object' }),
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
  })
}

const check = (options: Partial<Parameters<typeof checkPreset>[0]> = {}, extra: Record<string, unknown> = {}) =>
  checkPreset({
    modules: modules(extra),
    features,
    collections,
    fieldTypes: contactType(extra.fieldTypes ?? { type: 'object' }),
    ...options,
  })

describe('preset/live-write-not-judged', () => {
  it('refuses an override that writes a document without content.complete', () => {
    const { problems } = check({
      overrides: {
        updatePage: [
          'authn.requireUser',
          'authz.require:pages.write',
          { atomic: ['content.update:pages?expectedUpdatedAt=required'] },
        ],
      },
    })
    const found = problems.filter((problem) => problem.code === 'preset/live-write-not-judged')
    expect(found.map((problem) => problem.pipeline)).toEqual(['updatePage'])
    expect(found[0]?.message).toContain('content.complete:pages?status=published&initial=draft')
    expect(found[0]?.message).toContain('Fix: ')
  })

  it('accepts an override that keeps the step, and one that writes no document', () => {
    const { problems } = check({
      overrides: {
        updatePage: [
          'authn.requireUser',
          'authz.require:pages.write',
          {
            atomic: [
              'content.complete:pages?status=published&initial=draft',
              'content.update:pages?expectedUpdatedAt=required',
            ],
          },
        ],
      },
    })
    expect(problems.filter((problem) => problem.code === 'preset/live-write-not-judged')).toEqual([])
  })
})

describe("a pipeline of the project's own that writes a document", () => {
  const content = { collections, collectionsUi: undefined, modules: [] }
  const own = {
    name: 'importNews',
    steps: ['authn.requireUser', { atomic: ['content.update:pages?expectedUpdatedAt=required'] }],
  }

  it('is warned about without content.complete, naming the step to add', () => {
    const warnings = unjudgedPipelineWarnings([own], content)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({ code: 'preset/live-write-not-judged', pipeline: 'importNews' })
    expect(warnings[0]?.message).toContain('pipeline "importNews" writes "pages" without "content.complete:pages"')
    expect(warnings[0]?.hint).toContain('run "content.complete:pages?status=published&initial=draft"')
  })

  it('is left alone with the step, and for a collection the model does not have', () => {
    expect(
      unjudgedPipelineWarnings(
        [
          { name: 'a', steps: ['content.complete:pages?status=published', 'content.set:pages'] },
          { name: 'b', steps: ['content.create:elsewhere', 'content.list:pages'] },
        ],
        content,
      ),
    ).toEqual([])
  })
})

describe('preset/required-not-judged', () => {
  const named = { type: 'array', items: { type: 'object', required: ['title'] } }

  it('warns about an own body schema that names required without x-kestrel-filled', () => {
    const { warnings } = check({}, { body: named })
    const found = warnings.filter((warning) => warning.code === 'preset/required-not-judged')
    expect(found).toHaveLength(1)
    expect(found[0]?.message).toContain('"team.body"')
    expect(found[0]?.message).toContain('goes live unnoticed')
    expect(found[0]?.hint).toBe('add x-kestrel-filled beside required')
  })

  it('warns about the schema of a declared field type', () => {
    const { warnings } = check({}, { fieldTypes: { type: 'object', required: ['name'] } })
    expect(warnings.map((warning) => warning.code)).toContain('preset/required-not-judged')
  })

  it('warns where one object says what must be filled and another does not', () => {
    const partly = {
      type: 'object',
      required: ['title'],
      'x-kestrel-filled': ['title'],
      properties: {
        title: { type: 'string' },
        author: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
      },
    }
    const found = check({}, { fieldTypes: partly }).warnings.filter(
      (warning) => warning.code === 'preset/required-not-judged',
    )
    expect(found).toHaveLength(1)
  })

  it('stays quiet for required members that cannot hold an empty place', () => {
    const sized = {
      type: 'object',
      required: ['width', 'on', 'unit', 'code', 'tags'],
      properties: {
        width: { type: 'number' },
        on: { type: 'boolean' },
        unit: { enum: ['px', 'em'] },
        code: { type: 'string', minLength: 1 },
        tags: { type: 'array', minItems: 1 },
      },
    }
    expect(
      check({}, { fieldTypes: sized }).warnings.filter((warning) => warning.code === 'preset/required-not-judged'),
    ).toEqual([])
  })

  it("stays quiet for a schema that says what must be filled, one without required, and the preset's own", () => {
    const filled = { type: 'array', items: { type: 'object', required: ['title'], 'x-kestrel-filled': ['title'] } }
    const conditionOnly = {
      type: 'array',
      items: { type: 'object', if: { required: ['a'] }, then: { type: 'object' } },
    }
    for (const body of [filled, conditionOnly, { type: 'array' }]) {
      expect(check({}, { body }).warnings.filter((warning) => warning.code === 'preset/required-not-judged')).toEqual(
        [],
      )
    }
  })
})

describe('preset/required-members through $ref', () => {
  const warned = (schema: Record<string, unknown>) =>
    check({}, { fieldTypes: schema }).warnings.filter((warning) => warning.code === 'preset/required-not-judged')

  it('stays quiet for a referenced member that cannot hold an empty place', () => {
    expect(
      warned({
        type: 'object',
        required: ['width'],
        properties: { width: { $ref: '#/$defs/width' } },
        $defs: { width: { type: 'number' } },
      }),
    ).toEqual([])
    expect(
      warned({
        type: 'object',
        required: ['width'],
        properties: { width: { $ref: '#/definitions/size' } },
        definitions: { size: { $ref: '#/definitions/px' }, px: { type: 'number' } },
      }),
    ).toEqual([])
  })

  it('warns for a referenced member that can be empty, and for a reference it cannot resolve', () => {
    for (const $ref of ['#/$defs/name', '#/$defs/missing', 'other.json#/x', '#/$defs/loop']) {
      expect(
        warned({
          type: 'object',
          required: ['name'],
          properties: { name: { $ref } },
          $defs: { name: { type: 'string' }, loop: { $ref: '#/$defs/loop' } },
        }),
      ).toHaveLength(1)
    }
  })
})

describe('preset/content-null-required', () => {
  const without = (config: Record<string, unknown>) =>
    modules().map((entry) =>
      entry.use === '@michaelthielemann/kestrel-content-default' ? { use: entry.use, config } : entry,
    )
  const warned = (config: Record<string, unknown>) =>
    check({ modules: without(config) }).warnings.filter((warning) => warning.code === 'preset/content-null-required')

  it('warns where a hand-written content-default entry leaves rejectNullRequired out', () => {
    const [warning] = warned({ types: {} })
    expect(warning?.message).toBe(
      'preset: the "@michaelthielemann/kestrel-content-default" entry does not set rejectNullRequired, so emptying a required field without languages in a draft is refused with 400',
    )
    expect(warning?.hint).toBe('set rejectNullRequired: false in its config')
  })

  it('is silent where the key says either, and for presetModuleConfig()', () => {
    expect(warned({ rejectNullRequired: true })).toEqual([])
    expect(warned({ rejectNullRequired: false })).toEqual([])
    expect(check().warnings.filter((warning) => warning.code === 'preset/content-null-required')).toEqual([])
  })
})

describe('liveWhen of the content migrations', () => {
  const MIGRATIONS = '@michaelthielemann/kestrel-migrations-default'
  const events: CollectionModel = {
    kind: 'multi',
    fields: { name: { type: 'text', required: true }, state: { type: 'enum', options: ['hidden', 'shown'] } },
  }
  const types: Record<string, CollectionModel> = { ...collections, events }
  const collectionsUi = { events: { workflow: { field: 'state', live: 'shown', draft: 'hidden' } } }
  const derived = {
    settings: true,
    pages: { field: 'status', equals: 'published' },
    team: true,
    events: { field: 'state', equals: 'shown' },
  }

  function withMigrations() {
    const root = tempDir('kestrel-required-judged-')
    dirs.push(root)
    vi.stubEnv('KESTREL_APP_ROOT', root)
    return presetModuleConfig({
      dataDir: root,
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: join(root, 'blobs') } },
      model: { locales: ['de'], defaultLocale: 'de', types },
      features: ['migrations'],
      migrations: { migrations: [] },
      collectionsUi,
      fieldTypes: contactType({ type: 'object' }),
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    })
  }
  const warned = (modules: ReturnType<typeof withMigrations>) =>
    checkPreset({
      modules,
      features: ['migrations'],
      collections: types,
      collectionsUi,
      fieldTypes: contactType({ type: 'object' }),
    }).warnings.filter((warning) => warning.code === 'preset/migrations-live-when')

  it('is derived for every collection, singles included', () => {
    const entry = withMigrations().find((module) => module.use === MIGRATIONS)
    expect(entry === undefined ? undefined : effectiveModuleConfig(entry)).toMatchObject({ liveWhen: derived })
  })

  it('is named, ready to copy, where a hand-written entry leaves it out', () => {
    const modules = withMigrations().map((entry) =>
      entry.use === MIGRATIONS ? { use: MIGRATIONS, config: { migrations: [] } } : entry,
    )
    expect(warned(modules).map((warning) => `${warning.message}. Fix: ${warning.hint ?? ''}`)).toEqual([
      `preset: the "${MIGRATIONS}" entry has no liveWhen, so a content migration can leave a required field of a live entry empty. Fix: add liveWhen: ${JSON.stringify(derived)} to its config`,
    ])
  })

  it('names the collections a hand-written liveWhen leaves out, and only them', () => {
    const modules = withMigrations().map((entry) =>
      entry.use === MIGRATIONS
        ? {
            use: MIGRATIONS,
            config: { migrations: [], liveWhen: { settings: derived.settings, pages: derived.pages } },
          }
        : entry,
    )
    expect(warned(modules).map((warning) => `${warning.message}. Fix: ${warning.hint ?? ''}`)).toEqual([
      `preset: the "${MIGRATIONS}" entry has no liveWhen for team, events, so a content migration can leave a required field of a live entry empty. Fix: add ${JSON.stringify({ team: derived.team, events: derived.events })} to its liveWhen`,
    ])
  })

  it('is silent for a collection a hand-written liveWhen names as never live', () => {
    const modules = withMigrations().map((entry) =>
      entry.use === MIGRATIONS
        ? { use: MIGRATIONS, config: { migrations: [], liveWhen: { ...derived, team: false, events: false } } }
        : entry,
    )
    expect(warned(modules)).toEqual([])
  })

  it('is silent for presetModuleConfig() and for an entry that sets its own', () => {
    expect(warned(withMigrations())).toEqual([])
    const own = withMigrations().map((entry) =>
      entry.use === MIGRATIONS ? { use: MIGRATIONS, config: { migrations: [], liveWhen: {} } } : entry,
    )
    expect(warned(own)).toEqual([])
  })
})
