import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { checkPreset } from './index'
import type { CollectionModel, PresetOptions } from './index'
import type { PresetStep } from '../module-registry'

const STATUS = { type: 'enum' as const, options: ['draft', 'published'] }
const collections = {
  settings: { kind: 'single', fields: { title: { type: 'text' }, navigation: { type: 'json' } } },
  pages: {
    kind: 'multi',
    fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' }, status: STATUS },
  },
  blog: {
    kind: 'multi',
    mount: true,
    fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' }, status: STATUS },
  },
  news: { kind: 'multi', fields: { title: { type: 'text' }, rows: { type: 'json' } } },
  tags: { kind: 'multi', fields: { title: { type: 'text' } } },
  home: { kind: 'single', fields: { body: { type: 'json' }, status: STATUS } },
  redirects: { kind: 'single', fields: { rules: { type: 'json' } } },
  contact: { kind: 'single', fields: { mail: { type: 'text' } } },
} as const satisfies Record<string, CollectionModel>
const collectionsUi = { home: { editor: 'blocks' as const } }

const modules = [
  { use: '@michaelthielemann/kestrel-persistence-sqlite', defaults: { from: 'preset', values: {} } },
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-site-default' },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'pages.body': 'x', 'home.body': 'x', 'redirects.rules': 'x' } },
  },
  { use: '@michaelthielemann/kestrel-redirects-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

let appRoot: string

beforeEach(() => {
  appRoot = tempDir('kestrel-undeclared-content-')
  vi.stubEnv('KESTREL_APP_ROOT', appRoot)
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(appRoot, { recursive: true, force: true })
})

function check(options: Partial<PresetOptions<typeof collections>> = {}) {
  const checked = checkPreset({
    modules,
    features: ['redirects'],
    collections,
    collectionsUi,
    unlimitedLogin: true,
    ...options,
  })
  const steps = Object.fromEntries(
    checked.preset.pipelines.map((pipeline) => [pipeline.name, pipelineSteps(pipeline.steps)]),
  )
  return { ...checked, steps }
}

const PUBLIC = {
  getSettings: 'settings',
  listPages: 'pages',
  readPage: 'pages',
  resolvePage: 'pages',
  listBlog: 'blog',
  readBlog: 'blog',
  resolveBlog: 'blog',
  listNews: 'news',
  readNews: 'news',
  getHome: 'home',
}

describe("the preset's reads of collections with json fields", () => {
  it('leave out for visitors what the site no longer declares', () => {
    const { steps, problems } = check()
    expect(problems).toEqual([])
    for (const [pipeline, collection] of Object.entries(PUBLIC))
      expect(steps[pipeline], pipeline).toContain(`content.dropUndeclared:${collection}`)
  })

  it('read the mark of a hidden block first and the links last', () => {
    const { steps } = check()
    expect(steps.resolvePage?.map((step) => step.split(':', 1)[0])).toEqual([
      'authn.identifyUser',
      'authz.require',
      'redirects.lookup',
      'site.route',
      'site.resolve',
      'site.omitHiddenBlocks',
      'content.dropUndeclared',
      'site.resolveLinks',
      'authz.fields',
    ])
    expect(steps.listPages?.map((step) => step.split(':', 1)[0])).toEqual([
      'authn.identifyUser',
      'authz.require',
      'content.list',
      'site.omitHiddenBlocks',
      'content.dropUndeclared',
      'site.attachPaths',
      'authz.fields',
    ])
    expect(steps.getSettings?.map((step) => step.split(':', 1)[0])).toEqual([
      'authn.identifyUser',
      'authz.require',
      'content.get',
      'content.dropUndeclared',
      'site.resolveLinks',
      'authz.fields',
    ])
  })

  it('cover a collection whose own body schema knows no hidden blocks', () => {
    mkdirSync(join(appRoot, 'schemas'))
    writeFileSync(join(appRoot, 'schemas', 'blog.body.json'), JSON.stringify({ type: 'array' }))
    const { steps } = check()
    expect(steps.resolveBlog?.filter((step) => step.startsWith('site.omitHiddenBlocks'))).toEqual([])
    expect(steps.resolveBlog).toContain('content.dropUndeclared:blog')
  })

  it('keep everything where an editor loads, the one read of the redirects included, and add nothing to a collection without a json field', () => {
    const { steps } = check()
    expect(steps.getRedirects).toContain('content.get:redirects')
    const dropping = Object.keys(steps).filter((name) =>
      steps[name]?.some((step) => step.startsWith('content.dropUndeclared')),
    )
    expect(dropping.sort()).toEqual(Object.keys(PUBLIC).sort())
  })
})

describe('checkPreset', () => {
  const LIST: PresetStep[] = [
    'authn.identifyUser',
    'authz.require:news.read',
    'content.list:news',
    'authz.fields:news?shape=list',
  ]

  it('warns about a public read an override leaves without the step, with the place it goes to', () => {
    const { warnings, problems } = check({ overrides: { listNews: LIST } })
    expect(problems).toEqual([])
    expect(warnings).toContainEqual({
      code: 'preset/undeclared-content-delivered',
      pipeline: 'listNews',
      message:
        'preset: pipeline "listNews" reads collection "news" without "content.dropUndeclared:news", so visitors get the blocks and fields a schema no longer declares',
      hint: 'run "content.dropUndeclared:news" right after the read step, behind site.omitHiddenBlocks and before site.resolveLinks and authz.fields',
    })
  })

  it('says nothing about an override with the step', () => {
    const { warnings } = check({ overrides: { listNews: LIST.toSpliced(3, 0, 'content.dropUndeclared:news') } })
    expect(warnings.filter(({ code }) => code === 'preset/undeclared-content-delivered')).toEqual([])
  })

  it('refuses an editor read with the step, since a save from it deletes what it left out', () => {
    const steps: PresetStep[] = [
      'authn.requireUser',
      'authz.require:news.manage',
      'content.get:news',
      'content.dropUndeclared:news',
      'authz.fields:news?shape=item',
    ]
    expect(check({ overrides: { readAnyNews: steps } }).problems).toEqual([
      {
        code: 'preset/undeclared-content-editor-read',
        pipeline: 'readAnyNews',
        message:
          'preset: pipeline "readAnyNews" is a read the editor loads collection "news" from, and it runs "content.dropUndeclared" – a save would delete what the schemas no longer declare, and nobody would be asked; remove the step from this pipeline',
      },
    ])
  })

  it('names every single collection without the read the editor loads, which opens view only', () => {
    const { warnings, problems } = check({ exclude: ['getAnyHome', 'getAnyContact'] })
    expect(problems).toEqual([])
    const missing = warnings.filter(({ code }) => code === 'preset/editor-read-missing')
    expect(missing.map(({ message }) => /collection "(\w+)" .*"(\w+)"/.exec(message)?.slice(1, 3))).toEqual([
      ['home', 'getAnyHome'],
      ['contact', 'getAnyContact'],
    ])
    expect(missing[0]?.hint).toBe('keep "getAnyHome" in the preset')
  })
})
