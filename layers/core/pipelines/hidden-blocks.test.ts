import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkPreset, definePreset, hiddenBlockFields } from './index'
import { hiddenBlockVerdicts } from './hidden-blocks'
import type { CollectionModel, PresetOptions } from './index'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { clearHostWarnings, collectedHostWarnings } from '../config/host-warnings'

const pages: CollectionModel = {
  kind: 'multi',
  fields: {
    slug: { type: 'slug' },
    title: { type: 'text' },
    body: { type: 'json' },
    status: { type: 'enum', options: ['draft', 'published'] },
  },
}
const blog: CollectionModel = {
  kind: 'multi',
  mount: true,
  fields: {
    slug: { type: 'slug' },
    title: { type: 'text' },
    body: { type: 'json' },
    status: { type: 'enum', options: ['draft', 'published'] },
  },
}
const news: CollectionModel = { kind: 'multi', fields: { title: { type: 'text' }, body: { type: 'json' } } }
const home: CollectionModel = {
  kind: 'single',
  fields: { body: { type: 'json' }, status: { type: 'enum', options: ['draft', 'published'] } },
}
const footer: CollectionModel = { kind: 'single', fields: { body: { type: 'json' } } }
const settings: CollectionModel = { kind: 'single', fields: { title: { type: 'text' } } }

const modules = [
  { use: '@michaelthielemann/kestrel-persistence-sqlite', defaults: { from: 'preset', values: {} } },
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-site-default' },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'pages.body': 'x', 'home.body': 'x', 'footer.body': 'x' } },
  },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const collections: Record<string, CollectionModel> = { settings, pages, blog, news, home, footer }
const collectionsUi = { home: { editor: 'blocks' as const }, footer: { editor: 'blocks' as const } }

let appRoot: string

beforeEach(() => {
  appRoot = tempDir('kestrel-hidden-blocks-')
  vi.stubEnv('KESTREL_APP_ROOT', appRoot)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(appRoot, { recursive: true, force: true })
})

function ownSchema(name: string, schema: unknown): string {
  mkdirSync(join(appRoot, 'schemas'), { recursive: true })
  const path = join(appRoot, 'schemas', `${name}.body.json`)
  writeFileSync(path, JSON.stringify(schema))
  return path
}

function check(options: Partial<PresetOptions> = {}) {
  return checkPreset({ modules, features: [], collections, collectionsUi, unlimitedLogin: true, ...options })
}

function stepsOf(
  preset: { pipelines: { name: string; steps: Parameters<typeof pipelineSteps>[0] }[] },
  name: string,
): string[] {
  return pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [])
}

describe('hiddenBlockFields', () => {
  it('names the body of pages, of a mounted collection on the generated schema and of a single edited as blocks', () => {
    expect(hiddenBlockFields({ collections, collectionsUi })).toEqual({
      pages: ['body'],
      blog: ['body'],
      home: ['body'],
      footer: ['body'],
    })
  })

  it('leaves out a collection with its own body schema until its collectionsUi entry sets hiddenBlocks', () => {
    ownSchema('blog', { type: 'array' })
    expect(hiddenBlockFields({ collections, collectionsUi })).not.toHaveProperty('blog')
    expect(
      hiddenBlockFields({
        collections,
        collectionsUi: { ...collectionsUi, blog: { hiddenBlocks: true }, news: { hiddenBlocks: true } },
      }),
    ).toMatchObject({ blog: ['body'], news: ['body'] })
  })

  it('names a single edited as blocks with its own body schema too, so that its public read never delivers what an editor hid', () => {
    ownSchema('home', { type: 'array' })
    expect(hiddenBlockFields({ collections, collectionsUi })).toMatchObject({ home: ['body'] })
  })

  it('leaves out a single edited with fields, a body that is not json, and the built-in settings', () => {
    const fields = hiddenBlockFields({
      collections: {
        settings: { kind: 'single', fields: { body: { type: 'json' } } },
        footer,
        plain: { kind: 'multi', mount: true, fields: { body: { type: 'text' } } },
      },
    })
    expect(fields).toEqual({})
  })
})

describe("the preset's public reads of block collections", () => {
  it('leave hidden blocks out right after the read, before paths, links and the field cut', () => {
    const { preset, problems } = check()
    expect(problems).toEqual([])
    expect(stepsOf(preset, 'listPages')).toEqual([
      'authn.identifyUser',
      'authz.require:pages.read',
      'content.list:pages?status=published',
      'site.omitHiddenBlocks:pages?field=body',
      'content.dropUndeclared:pages',
      'site.attachPaths:pages?reachable',
      'authz.fields:pages?shape=list',
    ])
    expect(stepsOf(preset, 'resolveBlog')).toEqual([
      'authn.identifyUser',
      'authz.require:blog.read',
      'site.resolve:blog?status=published',
      'site.omitHiddenBlocks:blog?field=body',
      'content.dropUndeclared:blog',
      'site.resolveLinks:blog?status=published',
      'authz.fields:blog?shape=item',
    ])
    expect(stepsOf(preset, 'getHome')).toEqual([
      'authn.identifyUser',
      'authz.require:home.read',
      'content.get:home?status=published',
      'site.omitHiddenBlocks:home?field=body',
      'content.dropUndeclared:home',
      'authz.fields:home?shape=item',
    ])
    expect(stepsOf(preset, 'getFooter')).toEqual([
      'authn.identifyUser',
      'authz.require:footer.read',
      'content.get:footer',
      'site.omitHiddenBlocks:footer?field=body',
      'content.dropUndeclared:footer',
      'authz.fields:footer?shape=item',
    ])
  })

  it('keep them in the reads an editor loads from', () => {
    const { preset } = check()
    for (const name of [
      'listAllPages',
      'readAnyPage',
      'readAnyBlog',
      'getAnyHome',
      'getAnyFooter',
      'listNews',
      'readNews',
    ]) {
      expect(
        stepsOf(preset, name).filter((step) => step.startsWith('site.omitHiddenBlocks')),
        name,
      ).toEqual([])
    }
  })
})

describe('hiddenBlockVerdicts', () => {
  const booted = (exclude: readonly string[] = []) => {
    const { preset } = check()
    return Object.fromEntries(
      preset.pipelines
        .filter((pipeline) => !exclude.includes(pipeline.name))
        .map((pipeline) => [pipeline.name, pipelineSteps(pipeline.steps)]),
    )
  }
  const verdicts = (exclude?: readonly string[]) => hiddenBlockVerdicts(booted(exclude), { collections, collectionsUi })

  it('offers hiding where the public reads leave hidden blocks out and the editor loads the full document', () => {
    const all = verdicts()
    expect(Object.fromEntries(Object.entries(all).map(([name, verdict]) => [name, verdict.hideable]))).toEqual({
      pages: true,
      blog: true,
      home: true,
      footer: true,
    })
    expect(all.home).toMatchObject({ editorReadMissing: false })
    expect(all.footer).toMatchObject({ editorReadMissing: false })
  })

  it('withholds it from a single whose editor read is not booted', () => {
    expect(verdicts(['getAnyHome']).home).toMatchObject({ hideable: false, editorReadMissing: true })
  })

  it('has checkPreset warn about a single whose editor read is excluded, which every editor gets view only', () => {
    const { warnings, problems } = check({ exclude: ['getAnyHome'] })
    expect(problems).toEqual([])
    expect(warnings.map((warning) => warning.code)).toEqual(['preset/editor-read-missing'])
    expect(warnings[0]?.message).toContain('collection "home" runs without pipeline "getAnyHome"')
    expect(check().warnings).toEqual([])
  })

  it('withholds it from a multi collection whose editor read is not booted', () => {
    expect(verdicts(['readAnyPage']).pages).toMatchObject({ hideable: false, editorReadMissing: true })
  })
})

describe('checkPreset on hidden blocks', () => {
  it('warns about an override of a public read that delivers hidden blocks', () => {
    const { warnings, problems } = check({
      overrides: {
        listPages: [
          'authn.identifyUser',
          'authz.require:pages.read',
          'content.list:pages?status=published',
          'content.dropUndeclared:pages',
          'site.attachPaths:pages?reachable',
        ],
      },
    })
    expect(problems).toEqual([])
    expect(warnings).toEqual([
      {
        code: 'preset/hidden-blocks-delivered',
        pipeline: 'listPages',
        message:
          'preset: pipeline "listPages" reads collection "pages" without "site.omitHiddenBlocks:pages?field=body", so it delivers the blocks editors hid; a later major release refuses the pipeline',
        hint: 'run "site.omitHiddenBlocks:pages?field=body" right after the read step, before site.resolveLinks and authz.fields',
      },
    ])
  })

  it('refuses an editor read that would drop hidden blocks on save', () => {
    const { problems } = check({
      overrides: {
        getAnyFooter: [
          'authn.requireUser',
          'authz.require:footer.write',
          'content.get:footer',
          'site.omitHiddenBlocks:footer?field=body',
          'authz.fields:footer?shape=item',
        ],
      },
    })
    expect(problems.map(({ code, pipeline }) => ({ code, pipeline }))).toEqual([
      { code: 'preset/hidden-blocks-editor-read', pipeline: 'getAnyFooter' },
    ])
  })

  it('notes a collection with its own body schema, and does not warn about it', () => {
    const { notes, warnings } = check()
    expect(warnings).toEqual([])
    expect(notes.map((note) => note.code)).toEqual(['preset/hidden-blocks-own-schema'])
    expect(notes[0]?.message).toContain('collection "news" validates its body against its own schema')
  })

  it('has definePreset() print each note as an info line, apart from its warnings', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    clearHostWarnings()
    definePreset({ modules, features: [], collections, collectionsUi, unlimitedLogin: true })
    expect(info.mock.calls.map(([message]) => String(message))).toEqual([
      expect.stringContaining('collection "news" validates its body against its own schema'),
    ])
    expect(collectedHostWarnings()).toEqual([])
  })

  it('warns about an opted-in own body schema that declares no hidden property, and accepts one that does', () => {
    const without = ownSchema('news', {
      type: 'array',
      items: { type: 'object', properties: { type: { type: 'string' } } },
    })
    const opted = { ...collectionsUi, news: { hiddenBlocks: true } }
    const validator = (path: string) =>
      modules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
          ? { use: entry.use, config: { schemas: { 'news.body': path } } }
          : entry,
      )
    expect(
      check({ collectionsUi: opted, modules: validator(without) }).warnings.map((warning) => warning.code),
    ).toEqual(['preset/hidden-blocks-schema'])
    const declared = ownSchema('news', {
      type: 'array',
      items: { type: 'object', properties: { type: { type: 'string' }, hidden: { const: true } } },
    })
    expect(check({ collectionsUi: opted, modules: validator(declared) }).warnings).toEqual([])
    const single = ownSchema('home', {
      type: 'array',
      items: { type: 'object', properties: { type: { type: 'string' } } },
    })
    const own = modules.map((entry) =>
      entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
        ? { use: entry.use, config: { schemas: { 'home.body': single, 'footer.body': 'x' } } }
        : entry,
    )
    const [warning, ...rest] = check({ modules: own }).warnings
    expect([warning?.code, rest]).toEqual(['preset/hidden-blocks-schema', []])
    expect(warning?.message).toContain('the editors of collection "home" can hide blocks')
  })

  it('warns about a hand-written delivery-static entry that renders hidden blocks', () => {
    const delivery = (types: unknown) => [
      ...modules,
      { use: '@michaelthielemann/kestrel-renderer-nuxt' },
      { use: '@michaelthielemann/kestrel-delivery-static', config: { types } },
    ]
    const codes = (types: unknown) =>
      check({ features: ['delivery'], modules: delivery(types) }).warnings.map((warning) => warning.message)
    expect(codes({ pages: {}, blog: { omitHiddenBlocks: ['body'] } })).toEqual([
      'preset: module "@michaelthielemann/kestrel-delivery-static" renders type "pages" without omitHiddenBlocks for "body", so its renderer gets the blocks editors hid',
    ])
    expect(
      check({
        features: ['delivery'],
        modules: delivery({ pages: {}, blog: { omitHiddenBlocks: ['body'] } }),
      }).warnings.map((warning) => warning.hint),
    ).toEqual([
      'set types.pages.omitHiddenBlocks from hiddenBlockFields(), or build the entry with presetModuleConfig()',
    ])
    expect(codes({ pages: { omitHiddenBlocks: ['body'] }, blog: { omitHiddenBlocks: ['body'] } })).toEqual([])
  })
})
