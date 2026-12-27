import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { configSchema as bulkDefaultConfig } from '@michaelthielemann/kestrel-bulk-default'
import { configSchema as revisionsDefaultConfig } from '@michaelthielemann/kestrel-revisions-default'
import { configSchema as siteDefaultConfig } from '@michaelthielemann/kestrel-site-default'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import {
  checkPreset,
  definePreset,
  presetBulkConfig,
  presetSchemas,
  resolveWorkflowDefinitions,
} from '#kestrel/pipelines'
import type { Feature, Preset } from '#kestrel/pipelines'
import { envRobots } from '../../config'
import { presetModuleConfig } from '../../pipelines/config'
import {
  buildAdminSchema,
  type AdminSchemaSources,
  bulkMaxEntriesOf,
  anonymousOf,
  dataFallbackOf,
  dataOf,
  llmsFullOf,
  maxCascadeOf,
  revisionsKeptOf,
  robotsOf,
  robotsPolicyOf,
  schemaFromRun,
  searchOf,
  sitemapOf,
  siteRoutesOf,
  trashRetentionOf,
} from './admin-schema'
import type { HttpTriggerEntry } from './admin-capabilities'
import { fieldSchemasOf } from './bundled-schemas'
import {
  contentModel,
  contentTypes,
  defaultLocale,
  features,
  locales,
  prefixPrimary,
} from '../../../../playground/shared/model'
import fieldTypes from '../../../../playground/shared/field-types'
import { customFieldTypes } from '../../collections-ui'
import type { ContentType } from '../../collections-ui'
import collectionsUi from '../../../../playground/shared/collections-ui'

function readJson<T>(url: URL): T {
  const parsed: unknown = JSON.parse(readFileSync(fileURLToPath(url), 'utf-8'))
  return boundaryCast<T>(parsed, 'json')
}

const mediaModule = {
  use: '@michaelthielemann/kestrel-media-default',
  config: { trashRetentionDays: 30, replaceOriginals: true },
}

const allModules = [
  { use: '@michaelthielemann/kestrel-blobstore-filesystem' },
  { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
  { use: '@michaelthielemann/kestrel-persistence-sqlite' },
  { use: '@michaelthielemann/kestrel-sanitize-svg' },
  mediaModule,
  { use: '@michaelthielemann/kestrel-images-default' },
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default', config: { trashRetentionDays: 30 } },
  {
    use: '@michaelthielemann/kestrel-references-default',
    config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
  },
  { use: '@michaelthielemann/kestrel-links-default' },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: {
      schemas: {
        'pages.body': 'x',
        'pages.seo': 's',
        'blog.seo': 's',
        'redirects.rules': 'y',
        'departments.floor': 'z',
        'team.bio': 'z',
      },
    },
  },
  { use: '@michaelthielemann/kestrel-renderer-nuxt' },
  { use: '@michaelthielemann/kestrel-delivery-static' },
  { use: '@michaelthielemann/kestrel-redirects-default' },
  { use: '@michaelthielemann/kestrel-audit-persistence', config: { retentionDays: 365 } },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-insights' },
  { use: '@michaelthielemann/kestrel-revisions-default' },
  { use: '@michaelthielemann/kestrel-mfa-totp', config: { secretKey: '5a'.repeat(32) } },
  { use: '@michaelthielemann/kestrel-presence-memory' },
  {
    use: '@michaelthielemann/kestrel-inbox-default',
    config: {
      types: [
        'account.passwordSet',
        'account.updated',
        'account.secondFactorReset',
        'workflow.missed',
        'bulk.finished',
      ],
    },
  },
  {
    use: '@michaelthielemann/kestrel-bulk-default',
    config: presetBulkConfig({ features, collections: contentTypes, collectionsUi, modules: [mediaModule] }),
  },
]

function fullAccessTriggers(): HttpTriggerEntry[] {
  const preset = definePreset({ modules: allModules, features, collections: contentTypes, fieldTypes })
  return preset.triggers
    .filter((trigger): trigger is { http: string; pipeline: string } => 'http' in trigger)
    .map((trigger) => {
      const [method, path] = trigger.http.split(' ')
      return { method: method ?? '', path: path ?? '', pipeline: trigger.pipeline }
    })
}

const describedTypes: Record<string, ContentType> = {
  ...contentTypes,
  pages: {
    ...contentTypes.pages,
    fields: { ...contentTypes.pages.fields, accent: { type: 'text' }, blockAliases: { type: 'json' } },
  },
  blog: {
    ...contentTypes.blog,
    fields: {
      ...contentTypes.blog.fields,
      zone: { type: 'text' },
      doors: { type: 'text' },
      period: { type: 'json' },
      hours: { type: 'json' },
      days: { type: 'json' },
      blockAliases: { type: 'json' },
    },
  },
  settings: { ...contentTypes.settings, fields: { ...contentTypes.settings.fields, mounts: { type: 'json' } } },
}
const describedModel = { ...contentModel, types: describedTypes }
const customTypes = customFieldTypes(contentTypes, fieldTypes)
const triggers = fullAccessTriggers()

const siteServing = (pages: Record<string, unknown>) =>
  siteRoutesOf([
    { use: '@michaelthielemann/kestrel-site-default', config: { routes: { pages, blog: { mount: true } } } },
  ])

const sources = {
  model: describedModel,
  collectionsUi,
  features,
  prefixPrimary,
  siteRoutes: siteServing({ home: 'home' }),
  locales,
  defaultLocale,
  customTypes,
  fieldSchemas: fieldSchemasOf(
    [
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: presetSchemas({ features, collections: contentTypes, fieldTypes, collectionsUi }) },
      },
    ],
    { mode: 'none', schemas: {} },
  ),
  triggers,
  access: {},
  collections: contentTypes,
}
const schema = buildAdminSchema(sources)

describe('buildAdminSchema', () => {
  it('matches the frozen playground fixture', () => {
    const fixture = readJson<unknown>(new URL('../__fixtures__/admin-schema.json', import.meta.url))
    expect(schema).toEqual(fixture)
  })

  it('gives each field stored as json the schema the server checks it with, and no other field one', () => {
    const text = { type: 'text' }
    const built = buildAdminSchema({
      ...sources,
      fieldSchemas: { 'team.bio': text, 'settings.navigation': { type: 'array' }, 'settings.other': text },
    })
    const withSchema = built.collections.flatMap(({ name, fields }) =>
      Object.entries(fields).flatMap(([field, { schema: own }]) =>
        own === undefined ? [] : [[`${name}.${field}`, own]],
      ),
    )
    expect(withSchema).toEqual([['settings.navigation', { type: 'array' }]])
  })

  it("orders collections like the model's types", () => {
    expect(schema.collections.map((collection) => collection.name)).toEqual(Object.keys(contentModel.types))
  })

  it('takes locales and the primary locale from the described model', () => {
    expect(schema.locales).toEqual({
      all: [...contentModel.locales],
      primary: contentModel.defaultLocale,
      prefixPrimary,
    })
  })

  const collectionOf = (built: typeof schema, name: string) =>
    built.collections.find((collection) => collection.name === name)

  it('names the start page on the collections whose site route has one, as site-default is configured', () => {
    expect(collectionOf(schema, 'pages')?.startPage).toEqual({ field: 'slug', slug: 'home' })
    expect(collectionOf(schema, 'blog')?.startPage).toBeUndefined()
    expect(collectionOf(schema, 'team')?.startPage).toBeUndefined()
    expect(
      collectionOf(buildAdminSchema({ ...sources, siteRoutes: siteServing({ home: 'start' }) }), 'pages')?.startPage,
    ).toEqual({ field: 'slug', slug: 'start' })
    expect(
      collectionOf(buildAdminSchema({ ...sources, siteRoutes: siteServing({}) }), 'pages')?.startPage,
    ).toBeUndefined()
  })

  it('requires an address the content model requires, unless leaving it empty names the start page', () => {
    expect(collectionOf(schema, 'blog')?.fields.slug?.required).toBe(true)
    expect(collectionOf(schema, 'pages')?.fields.slug?.required).toBe(false)
  })

  it('falls back to the consumer locales when the model describes none', () => {
    const fallback = buildAdminSchema({
      model: { types: describedTypes },
      collectionsUi,
      features,
      prefixPrimary,
      locales,
      defaultLocale,
      triggers,
      access: {},
    })
    expect(fallback.locales).toEqual({ all: [...locales], primary: defaultLocale, prefixPrimary })
  })

  it('reports a collection unpublished when its publish-status pipeline never booted, even though its name is routed', () => {
    const unbooted = buildAdminSchema({
      model: describedModel,
      collectionsUi,
      features,
      prefixPrimary,
      locales,
      defaultLocale,
      customTypes,
      triggers: [],
      access: {},
    })
    const pages = unbooted.collections.find((collection) => collection.name === 'pages')
    expect(pages?.routed).toBe(true)
    expect(pages?.published).toBe(false)
  })

  describe('whether an editor may hide blocks', () => {
    const booted = (preset: Preset) =>
      preset.pipelines.map((pipeline) => ({
        name: pipeline.name,
        steps: pipelineSteps(pipeline.steps).map((spec) => ({ spec })),
      }))
    const hideable = (pipelines: ReturnType<typeof booted> | undefined) =>
      Object.fromEntries(
        buildAdminSchema({ ...sources, ...(pipelines === undefined ? {} : { pipelines }) }).collections.map(
          (collection) => [collection.name, collection.blocks.hideable === true],
        ),
      )
    const composed = (overrides: Parameters<typeof checkPreset>[0]['overrides']) =>
      booted(
        checkPreset({ modules: allModules, features, collections: contentTypes, collectionsUi, fieldTypes, overrides })
          .preset,
      )

    it('offers hiding for every block collection whose public reads leave hidden blocks out and whose editor reads keep them', () => {
      expect(
        hideable(
          booted(definePreset({ modules: allModules, features, collections: contentTypes, collectionsUi, fieldTypes })),
        ),
      ).toEqual({ settings: false, redirects: false, pages: true, blog: true, team: false, departments: false })
    })

    it('withdraws it when the read the editor loads from is not booted', () => {
      const all = booted(
        definePreset({ modules: allModules, features, collections: contentTypes, collectionsUi, fieldTypes }),
      )
      const blocksOf = (pipelines: ReturnType<typeof booted>) =>
        buildAdminSchema({ ...sources, pipelines }).collections.find((collection) => collection.name === 'pages')
          ?.blocks
      expect(blocksOf(all)).toEqual({ enabled: true, hideable: true })
      expect(blocksOf(all.filter((pipeline) => pipeline.name !== 'readAnyPage'))).toEqual({ enabled: true })
    })

    it('offers it nowhere without the booted pipelines', () => {
      expect(Object.values(hideable(undefined))).not.toContain(true)
    })

    it('withdraws it from a collection whose public read an override leaves without the step, or whose editor read runs it', () => {
      const listBlog = [
        'authn.identifyUser',
        'authz.require:blog.read',
        'content.list:blog?status=published',
        'site.attachPaths:blog?reachable',
        'authz.fields:blog?shape=list',
      ] as const
      expect(hideable(composed({ listBlog: [...listBlog] }))).toMatchObject({ pages: true, blog: false })
      const readAnyPage = [
        'authn.requireUser',
        'authz.require:pages.manage',
        'content.get:pages',
        'site.omitHiddenBlocks:pages?field=body',
        'site.attachPaths:pages',
      ] as const
      expect(hideable(composed({ readAnyPage: [...readAnyPage] }))).toMatchObject({ pages: false, blog: true })
    })
  })

  it('says of a single collection that its public read falls back to the default language, and of no page or entry of a mounted collection', () => {
    const flagged = (singlesWithFallback: string[]) => {
      const preset = definePreset({
        modules: allModules,
        features,
        collections: contentTypes,
        collectionsUi,
        fieldTypes,
        singlesWithFallback,
      })
      const pipelines = preset.pipelines.map((pipeline) => ({
        name: pipeline.name,
        steps: pipelineSteps(pipeline.steps).map((spec) => ({ spec })),
      }))
      return buildAdminSchema({ ...sources, pipelines })
        .collections.filter((collection) => collection.publicFallback)
        .map(({ name }) => name)
        .sort()
    }
    expect(flagged([])).toEqual([])
    expect(flagged(['settings'])).toEqual(['settings'])
  })

  const flags = (built: typeof schema) =>
    Object.fromEntries(
      built.collections.flatMap(({ name, publicFallback }) =>
        publicFallback === undefined ? [] : [[name, publicFallback]],
      ),
    )

  it('names the fields that data files fill from the default language, and no other', () => {
    const modules = [
      {
        use: '@michaelthielemann/kestrel-delivery-static',
        config: {
          data: {
            collections: {
              team: {
                fields: [
                  'name',
                  'role',
                  'department.name',
                  'period.from',
                  'period.to',
                  'hours[].day',
                  { whole: 'openingHours' },
                ],
                fallback: true,
              },
              departments: { fields: ['name'] },
            },
          },
        },
      },
    ]
    const filled = ['name', 'role', 'department', 'period', 'hours', 'openingHours']
    expect(dataFallbackOf(modules)).toEqual({ team: filled })
    expect(dataFallbackOf([])).toEqual({})
    expect(flags(buildAdminSchema({ ...sources, dataFallback: dataFallbackOf(modules) }))).toEqual({ team: filled })
  })

  it('counts a public list that falls back for every field, ahead of data files that fill some, and no read behind a login', () => {
    const booted = (name: string, steps: string[]) => ({ name, steps: steps.map((spec) => ({ spec })) })
    const built = buildAdminSchema({
      ...sources,
      dataFallback: { team: ['name'] },
      pipelines: [
        booted('listTeam', ['authn.identifyUser', 'content.list:team?fallback=true']),
        booted('listDepartments', ['authn.requireUser', 'content.list:departments?fallback=true']),
      ],
    })
    expect(flags(built)).toEqual({ team: true })
  })

  it('reads what visitors may do from the authz-roles of a module list', () => {
    expect(
      anonymousOf([{ use: '@michaelthielemann/kestrel-authz-roles', config: { anonymous: ['team.read'] } }]),
    ).toEqual(['team.read'])
    expect(anonymousOf([{ use: '@michaelthielemann/kestrel-authz-roles', config: {} }])).toEqual([])
    expect(anonymousOf([{ use: 'a-module-of-the-site' }])).toBeUndefined()
  })

  it('counts no read that visitors have no permission for', () => {
    const pipelines = [
      {
        name: 'listTeam',
        steps: [
          { spec: 'authn.identifyUser' },
          { spec: 'authz.require:team.read' },
          { spec: 'content.list:team?fallback=true' },
        ],
      },
    ]
    const built = (anonymous: string[]) => flags(buildAdminSchema({ ...sources, pipelines, anonymous }))
    expect([built([]), built(['team.*'])]).toEqual([{}, { team: true }])
  })

  it('names the singles the editor loads from a read of its own, which the redirects do not have', () => {
    expect(schema.collections.filter((collection) => collection.editorRead).map(({ name }) => name)).toEqual([
      'settings',
    ])
    expect(
      schema.collections
        .filter((collection) => collection.mode === 'single')
        .map(({ name }) => name)
        .sort(),
    ).toEqual(['redirects', 'settings'])
  })

  it('derives the pages workflow from the status enum', () => {
    const pages = schema.collections.find((collection) => collection.name === 'pages')
    expect(pages?.workflow).toEqual({ field: 'status', live: 'published', draft: 'draft', done: 'finished' })
  })

  it('leaves a collection without a status field without a workflow', () => {
    const settings = schema.collections.find((collection) => collection.name === 'settings')
    expect(settings?.workflow).toBeUndefined()
  })

  it("names every collection's verb capabilities, none denied", () => {
    const pages = schema.collections.find((collection) => collection.name === 'pages')
    expect(pages?.capabilities.update).toEqual({ method: 'PATCH', path: '/pages/:id' })
    expect(pages?.capabilities.delete).toEqual({ method: 'DELETE', path: '/pages/:id' })
    const settings = schema.collections.find((collection) => collection.name === 'settings')
    expect(settings?.capabilities.get).toEqual({ method: 'GET', path: '/settings' })
  })

  it("never lists a collection's own pipeline in the top-level capabilities", () => {
    expect(schema.capabilities.updatePage).toBeUndefined()
    expect(schema.capabilities.getSettings).toBeUndefined()
  })

  it('lists a pipeline outside any collection under its own name', () => {
    expect(schema.capabilities.deleteUser).toEqual({ method: 'DELETE', path: '/users/:id' })
  })

  it('reports the media trash as composed whatever the caller may reach, and not without its trigger', () => {
    const denied = buildAdminSchema({ ...sources, access: { trashMedia: 'denied', trashMediaFolder: 'denied' } })
    expect(denied.mediaTrash).toBe(true)
    expect(denied.capabilities.trashMedia).toBeUndefined()
    const off = buildAdminSchema({
      ...sources,
      triggers: triggers.filter((trigger) => trigger.pipeline !== 'trashMedia'),
    })
    expect(off.mediaTrash).toBeUndefined()
  })

  it('reports that the media update accepts a text origin only when a booted step names it among its input', () => {
    const update = (properties: Record<string, unknown>) => [
      {
        name: 'updateMedia',
        steps: [{ spec: 'media.update', description: { input: { type: 'object', properties } } }],
      },
    ]
    expect(
      buildAdminSchema({ ...sources, pipelines: update({ alt: { type: 'string' }, textOrigin: { type: 'object' } }) })
        .mediaTextOrigin,
    ).toBe(true)
    expect(
      buildAdminSchema({ ...sources, pipelines: update({ alt: { type: 'string' } }) }).mediaTextOrigin,
    ).toBeUndefined()
    expect(
      buildAdminSchema({
        ...sources,
        pipelines: [
          {
            name: 'listMedia',
            steps: [{ spec: 'media.list', description: { input: { properties: { textOrigin: {} } } } }],
          },
        ],
      }).mediaTextOrigin,
    ).toBeUndefined()
    expect(buildAdminSchema(sources).mediaTextOrigin).toBeUndefined()
  })

  it('reports that a moved page stays at its old address until it is delivered only when no booted pipeline publishes the redirect before', () => {
    const writing = (...reads: string[]) => ({
      name: 'refreshRedirects',
      steps: [{ spec: 'redirects.export', description: { reads } }],
    })
    const saving = {
      name: 'setRedirects',
      steps: [{ spec: 'redirects.export', description: { reads: ['deliveredPaths?'] } }],
    }
    const served = (pipelines: AdminSchemaSources['pipelines']) =>
      buildAdminSchema({ ...sources, pipelines }).keepsPreviousAddress
    expect(served([writing('deliveredPaths?'), saving])).toBe(true)
    expect(served([{ name: 'createPage', steps: [{ spec: 'content.create:pages' }] }])).toBe(true)
    expect(served([writing(), saving])).toBeUndefined()
    expect(served([{ name: 'refreshRedirects', steps: [{ spec: 'redirects.export' }] }])).toBeUndefined()
    expect(served(undefined)).toBeUndefined()
  })

  it('reports llms-full.txt only when delivery-static writes it', () => {
    expect(buildAdminSchema({ ...sources, llmsFull: true }).llmsFull).toBe(true)
    expect(buildAdminSchema({ ...sources, llmsFull: false }).llmsFull).toBeUndefined()
  })

  it('reports the data files only when delivery-static writes any', () => {
    expect(buildAdminSchema({ ...sources, data: true }).data).toBe(true)
    expect(buildAdminSchema({ ...sources, data: false })).not.toHaveProperty('data')
    const delivery = (config: Record<string, unknown>) => [
      { use: '@michaelthielemann/kestrel-delivery-static', config },
    ]
    expect(dataOf(delivery({ data: { collections: { team: { liveWhen: {}, fields: ['name'] } } } }))).toBe(true)
    expect(dataOf(delivery({ data: { collections: {} } }))).toBe(false)
    expect(dataOf(delivery({}))).toBe(false)
  })

  it('reports the search index only when delivery-static writes it', () => {
    expect(buildAdminSchema({ ...sources, search: true }).search).toBe(true)
    expect(buildAdminSchema({ ...sources, search: false }).search).toBeUndefined()
    const delivery = (config: unknown) => [{ use: '@michaelthielemann/kestrel-delivery-static', config }]
    expect(searchOf(delivery({ search: { enabled: true } }))).toBe(true)
    expect(searchOf(delivery({ search: { enabled: false } }))).toBe(false)
    expect(searchOf(delivery({}))).toBe(false)
  })

  it('reports the effective robots.txt policy with its source, and leaves it out without one', () => {
    expect(
      buildAdminSchema({ ...sources, robots: true, robotsPolicy: { policy: 'allow', source: 'default' } }).robotsPolicy,
    ).toEqual({ policy: 'allow', source: 'default' })
    expect(buildAdminSchema({ ...sources, robots: true }).robotsPolicy).toBeUndefined()
  })

  it('carries the reports the caller is scoped on, and nothing without them', () => {
    expect(buildAdminSchema({ ...sources, reports: { references: true } }).reports).toEqual({ references: true })
    expect(buildAdminSchema({ ...sources }).reports).toBeUndefined()
  })

  it('reports robots.txt and sitemap.xml only when delivery-static writes them', () => {
    expect(buildAdminSchema({ ...sources, robots: true, sitemap: true })).toMatchObject({ robots: true, sitemap: true })
    const off = buildAdminSchema({ ...sources, robots: false, sitemap: false })
    expect(off.robots).toBeUndefined()
    expect(off.sitemap).toBeUndefined()
  })
})

describe('schemaFromRun', () => {
  const sources = { collectionsUi, features, prefixPrimary, locales, defaultLocale, customTypes, triggers }

  it('turns a run whose result ends with authz.describePipelineAccess into a 200 admin schema', () => {
    const run = { runId: 'r1', status: 200, result: { ...describedModel, pipelineAccess: { deleteUser: 'granted' } } }
    const result = schemaFromRun(run, sources)
    expect(result.status).toBe(200)
  })

  it('answers 500 when the model run carries no pipeline access', () => {
    const run = { runId: 'r2', status: 200, result: { ...describedModel } }
    const result = schemaFromRun(run, sources)
    expect(result).toEqual({
      status: 500,
      body: {
        error:
          'adminSchemaModel: result.pipelineAccess missing – the pipeline must end with authz.describePipelineAccess',
        code: 'INTERNAL',
        retryable: false,
      },
    })
  })

  it('answers 500 when a step replaced ctx.result with a non-object', () => {
    const run = { runId: 'r3', status: 200, result: 'not an object' }
    const result = schemaFromRun(run, sources)
    expect(result.status).toBe(500)
  })

  it('answers 500 when pipelineAccess is an array instead of a verdict map', () => {
    const run = { runId: 'r4', status: 200, result: { ...describedModel, pipelineAccess: [] } }
    const result = schemaFromRun(run, sources)
    expect(result.status).toBe(500)
  })
})

describe('maxCascadeOf', () => {
  const site = (config: unknown) => [{ use: '@michaelthielemann/kestrel-site-default', config }]

  it("reports site-default's maxCascade, its default with routes, and nothing without them", () => {
    expect(maxCascadeOf(site({ routes: { pages: {} }, maxCascade: 250 }))).toBe(250)
    expect(maxCascadeOf(site({ routes: { pages: {} } }))).toBe(1000)
    expect(maxCascadeOf(site({}))).toBeUndefined()
  })

  it("follows the default site-default's own schema gives, so a changed backend default shows in the admin schema", () => {
    const routes = { pages: {} }
    expect(maxCascadeOf(site({ routes }))).toBe(siteDefaultConfig.parse({ routes }).maxCascade)
  })

  it('names the written maxCascade of a config that does not parse and none otherwise', () => {
    expect(maxCascadeOf(site({ routes: { pages: {} }, maxCascade: 250, unknown: true }))).toBe(250)
    expect(maxCascadeOf(site({ routes: { pages: {} }, unknown: true }))).toBeUndefined()
  })
})

describe('bulkMaxEntriesOf', () => {
  const bulk = (config: unknown) => [{ use: '@michaelthielemann/kestrel-bulk-default', config }]

  it("reports bulk-default's maxEntries, the default of its own schema where none is set, and nothing without the module", () => {
    expect(bulkMaxEntriesOf(bulk({ routes: [], maxEntries: 250 }))).toBe(250)
    expect(bulkMaxEntriesOf(bulk({ routes: [] }))).toBe(bulkDefaultConfig.parse({ routes: [] }).maxEntries)
    expect(bulkMaxEntriesOf([])).toBeUndefined()
  })
})

describe('revisionsKeptOf', () => {
  const revisions = (config?: unknown) => [{ use: '@michaelthielemann/kestrel-revisions-default', config }]

  it('reports how many versions revisions-default keeps, the default of its own schema where none is set, and nothing without the module', () => {
    expect(revisionsKeptOf(revisions({ keep: 1 }))).toBe(1)
    expect(revisionsKeptOf(revisions())).toBe(revisionsDefaultConfig.parse({}).keep)
    expect(revisionsKeptOf([])).toBeUndefined()
    expect(buildAdminSchema({ ...sources, revisionsKept: 1 }).revisionsKept).toBe(1)
    expect(buildAdminSchema(sources)).not.toHaveProperty('revisionsKept')
  })
})

describe('trashRetentionOf', () => {
  const content = (config?: unknown) => ({ use: '@michaelthielemann/kestrel-content-default', config })
  const media = (config?: unknown) => ({ use: '@michaelthielemann/kestrel-media-default', config })

  it('reports the days of the trash of entries and of files, and nothing for one the site does not have', () => {
    expect(trashRetentionOf([content({ trashRetentionDays: 14 }), media({ trashRetentionDays: 7 })])).toEqual({
      entries: 14,
      files: 7,
    })
    expect(trashRetentionOf([content({}), media({ trashRetentionDays: 7 })])).toEqual({ files: 7 })
    expect(trashRetentionOf([content(), media()])).toBeUndefined()
    expect(buildAdminSchema({ ...sources, trashRetention: { entries: 14 } }).trashRetention).toEqual({ entries: 14 })
    expect(buildAdminSchema(sources)).not.toHaveProperty('trashRetention')
  })
})

describe('llmsFullOf', () => {
  const delivery = (llms: unknown) => [
    { use: '@michaelthielemann/kestrel-delivery-static', defaults: { from: 'preset', values: { llms } } },
  ]

  it("answers whether delivery-static's llms.full is on, which it is not by default or without delivery-static", () => {
    expect(llmsFullOf(delivery({ full: true }))).toBe(true)
    expect(llmsFullOf(delivery({ full: false }))).toBe(false)
    expect(llmsFullOf([{ use: '@michaelthielemann/kestrel-delivery-static', config: { types: {} } }])).toBe(false)
    expect(llmsFullOf([])).toBe(false)
  })
})

describe('robotsOf and sitemapOf', () => {
  const delivery = (config: Record<string, unknown>) => [
    { use: '@michaelthielemann/kestrel-delivery-static', config: { types: {}, ...config } },
  ]

  it('answer that delivery-static writes robots.txt unless robots is false', () => {
    expect(robotsOf(delivery({}))).toBe(true)
    expect(robotsOf(delivery({ robots: { policy: 'allow' } }))).toBe(true)
    expect(robotsOf(delivery({ robots: false }))).toBe(false)
    expect(robotsOf([])).toBe(false)
  })

  it('answer that delivery-static writes sitemap.xml only with a site URL and the sitemap left on', () => {
    expect(sitemapOf(delivery({ siteUrl: 'https://example.org' }))).toBe(true)
    expect(sitemapOf(delivery({ siteUrl: 'https://example.org', sitemap: false }))).toBe(false)
    expect(sitemapOf(delivery({}))).toBe(false)
    expect(sitemapOf(delivery({ siteUrl: '' }))).toBe(false)
    expect(sitemapOf([])).toBe(false)
  })
})

describe('robotsPolicyOf', () => {
  const DELIVERY = '@michaelthielemann/kestrel-delivery-static'
  const handWritten = (robots?: unknown) => [
    { use: DELIVERY, config: { types: {}, ...(robots === undefined ? {} : { robots }) } },
  ]
  const fromPreset = (derived: Record<string, unknown>, own?: Record<string, unknown>) => [
    {
      use: DELIVERY,
      defaults: { from: 'preset', values: { types: {}, ...derived } },
      ...(own === undefined ? {} : { config: own }),
    },
  ]

  it('names a policy the project set itself as coming from the configuration, whatever the environment says', () => {
    expect(
      robotsPolicyOf(handWritten({ policy: 'disallow' }), { NODE_ENV: 'production', KESTREL_ROBOTS_POLICY: 'allow' }),
    ).toEqual({ policy: 'disallow', source: 'config' })
    expect(robotsPolicyOf(fromPreset({ robots: { policy: 'allow' } }, { robots: { policy: 'disallow' } }), {})).toEqual(
      { policy: 'disallow', source: 'config' },
    )
  })

  it('names an own policy that equals KESTREL_ROBOTS_POLICY as coming from it, as in a project that passes robots: envRobots()', () => {
    expect(robotsPolicyOf(handWritten({ policy: 'disallow' }), { KESTREL_ROBOTS_POLICY: 'disallow' })).toEqual({
      policy: 'disallow',
      source: 'env',
    })
    expect(robotsPolicyOf(handWritten({ policy: 'allow' }), { KESTREL_ROBOTS_POLICY: 'disallow' })).toEqual({
      policy: 'allow',
      source: 'config',
    })
    expect(robotsPolicyOf(handWritten({ policy: 'allow' }), { KESTREL_ROBOTS_POLICY: 'nonsense' })).toEqual({
      policy: 'allow',
      source: 'config',
    })
  })

  describe("with the template's robots: envRobots() through presetModuleConfig", () => {
    afterEach(() => {
      vi.unstubAllEnvs()
    })

    const built = () =>
      presetModuleConfig({
        dataDir: '/srv/data',
        blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/data/blobs' } },
        model: { types: {} },
        features: ['delivery', 'sanitizeSvg'],
        roles: { roles: { admin: ['*'] }, anonymous: [] },
        bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
        robots: envRobots(),
      })

    it('reports the variable as the source when it is set', () => {
      vi.stubEnv('KESTREL_ROBOTS_POLICY', 'disallow')
      expect(robotsPolicyOf(built(), process.env)).toEqual({ policy: 'disallow', source: 'env' })
    })

    it('reports the default when it is unset', () => {
      vi.stubEnv('KESTREL_ROBOTS_POLICY', undefined)
      vi.stubEnv('NODE_ENV', 'production')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const modules = built()
      warn.mockRestore()
      expect(robotsPolicyOf(modules, process.env)).toEqual({ policy: 'allow', source: 'default' })
    })
  })

  it('names a policy the preset derived as coming from KESTREL_ROBOTS_POLICY when the variable is set, else as the default', () => {
    expect(
      robotsPolicyOf(fromPreset({ robots: { policy: 'disallow' } }), {
        NODE_ENV: 'production',
        KESTREL_ROBOTS_POLICY: 'disallow',
      }),
    ).toEqual({ policy: 'disallow', source: 'env' })
    expect(robotsPolicyOf(fromPreset({ robots: { policy: 'allow' } }), { NODE_ENV: 'production' })).toEqual({
      policy: 'allow',
      source: 'default',
    })
    expect(
      robotsPolicyOf(fromPreset({ robots: { policy: 'allow' } }), {
        NODE_ENV: 'production',
        KESTREL_ROBOTS_POLICY: '',
      }),
    ).toEqual({ policy: 'allow', source: 'default' })
  })

  it("applies delivery-static's own rule to an entry without a policy: allow for a production process, else disallow", () => {
    expect(robotsPolicyOf(handWritten({}), { NODE_ENV: 'production' })).toEqual({ policy: 'allow', source: 'default' })
    expect(robotsPolicyOf(handWritten(), { NODE_ENV: 'production' })).toEqual({ policy: 'allow', source: 'default' })
    expect(robotsPolicyOf(handWritten({}), { NODE_ENV: 'development' })).toEqual({
      policy: 'disallow',
      source: 'default',
    })
    expect(robotsPolicyOf(handWritten({}), {})).toEqual({ policy: 'disallow', source: 'default' })
  })

  it('does not credit KESTREL_ROBOTS_POLICY to a preset entry whose robots override carries no policy', () => {
    const overridden = fromPreset({}, { robots: { extra: ['Disallow: /preview/'] } })
    expect(robotsPolicyOf(overridden, { NODE_ENV: 'production', KESTREL_ROBOTS_POLICY: 'disallow' })).toEqual({
      policy: 'allow',
      source: 'default',
    })
  })

  it('leaves the policy out when no robots.txt is written', () => {
    expect(robotsPolicyOf(handWritten(false), { NODE_ENV: 'production' })).toBeUndefined()
    expect(
      robotsPolicyOf(fromPreset({ robots: { policy: 'allow' } }, { robots: false }), { NODE_ENV: 'production' }),
    ).toBeUndefined()
    expect(robotsPolicyOf([], { NODE_ENV: 'production' })).toBeUndefined()
  })
})

describe('buildAdminSchema with the workflow feature', () => {
  const withWorkflow: readonly Feature[] = [...features, 'workflow']
  const workflowEntry = {
    use: '@michaelthielemann/kestrel-workflow-default',
    config: { collections: { pages: 'default', blog: 'review' } },
  }
  const workflowTypes: Record<string, ContentType> = {
    ...describedTypes,
    blog: {
      ...describedTypes.blog,
      fields: {
        ...describedTypes.blog.fields,
        status: {
          type: 'enum',
          options: ['draft', 'finished', 'review', 'published'],
          required: true,
          localized: true,
        },
      },
    },
  }
  const workflowUi = {
    ...collectionsUi,
    blog: {
      ...collectionsUi.blog,
      fieldOverrides: {},
      workflow: { field: 'status', live: 'published', draft: 'draft' },
    },
  }
  const workflowModules = [
    ...allModules.map((entry) =>
      entry.use === '@michaelthielemann/kestrel-bulk-default'
        ? {
            ...entry,
            config: presetBulkConfig({
              features: withWorkflow,
              collections: workflowTypes,
              collectionsUi: workflowUi,
              modules: [mediaModule, workflowEntry],
            }),
          }
        : entry,
    ),
    workflowEntry,
  ]
  const preset = definePreset({
    modules: workflowModules,
    features: withWorkflow,
    collections: workflowTypes,
    collectionsUi: workflowUi,
    fieldTypes,
  })
  const workflowTriggers: HttpTriggerEntry[] = preset.triggers
    .filter((trigger): trigger is { http: string; pipeline: string } => 'http' in trigger)
    .map((trigger) => {
      const [method, path] = trigger.http.split(' ')
      return { method: method ?? '', path: path ?? '', pipeline: trigger.pipeline }
    })
  const definitions = resolveWorkflowDefinitions(workflowModules, workflowTypes)
  const workflows = definitions !== undefined && 'definitions' in definitions ? definitions.definitions : undefined
  const build = (access: Record<string, 'granted' | 'denied' | 'unknown'> = {}) =>
    buildAdminSchema({
      ...sources,
      model: { ...describedModel, types: workflowTypes },
      collectionsUi: workflowUi,
      features: withWorkflow,
      triggers: workflowTriggers,
      access,
      workflows,
    })

  it('lists each transition of the definition with its route, comment mode and source states', () => {
    const pages = build().collections.find((collection) => collection.name === 'pages')
    expect(pages?.transitions?.map((transition) => transition.name)).toEqual([
      'publish',
      'unpublish',
      'finish',
      'reopen',
    ])
    expect(pages?.transitions?.[0]).toMatchObject({
      name: 'publish',
      from: ['draft', 'finished'],
      to: 'published',
      comment: 'none',
      run: { method: 'POST', path: '/admin/pages/:id/transitions/publish' },
      schedule: { method: 'PUT', path: '/admin/pages/:id/transitions/publish/schedule' },
      unschedule: { method: 'DELETE', path: '/admin/pages/:id/transitions/publish/schedule' },
    })
    expect(pages?.transitions?.[2]?.schedule).toBeUndefined()
    expect(pages?.workflowStatus).toEqual({ method: 'GET', path: '/admin/pages/:id/workflow' })
    expect(pages?.workflowHistory).toEqual({ method: 'GET', path: '/admin/pages/:id/workflow/history' })
  })

  it('takes the comment mode from a template that asks for one', () => {
    const blog = build().collections.find((collection) => collection.name === 'blog')
    expect(blog?.transitions?.find((transition) => transition.name === 'reject')?.comment).toBe('required')
  })

  it('leaves out the control of a transition the caller may not run, and keeps the others', () => {
    const pages = build({ transitionPagePublish: 'denied', scheduleTransitionPagePublish: 'denied' }).collections.find(
      (collection) => collection.name === 'pages',
    )
    const publish = pages?.transitions?.find((transition) => transition.name === 'publish')
    expect(publish?.run).toBeUndefined()
    expect(publish?.schedule).toBeUndefined()
    expect(publish?.unschedule).toBeDefined()
    expect(pages?.transitions?.find((transition) => transition.name === 'unpublish')?.run).toBeDefined()
  })

  it('names on each transition the route that starts it for many entries, and keeps the other actions beside them', () => {
    const blog = build().collections.find((collection) => collection.name === 'blog')
    expect(blog?.transitions?.map(({ name, bulk }) => [name, bulk])).toEqual(
      (blog?.transitions ?? []).map(({ name }) => [
        name,
        { method: 'POST', path: `/admin/blog/bulk/transition-${name}` },
      ]),
    )
    expect(Object.keys(blog?.bulk ?? {})).toEqual(['delete', 'restore'])
  })

  it('names no such route on a transition the caller may not start for many entries', () => {
    const pages = build({ startBulkPageTransitionPublish: 'denied' }).collections.find(
      (collection) => collection.name === 'pages',
    )
    expect(pages?.transitions?.filter(({ bulk }) => bulk === undefined).map(({ name }) => name)).toEqual(['publish'])
  })

  it("keeps the pipelines of a collection's workflow out of the global capabilities", () => {
    const globals = Object.keys(build().capabilities)
    expect(globals.filter((name) => /Transition|^(page|blog)Workflow/.test(name))).toEqual([])
  })

  it('gives a collection no transitions without the definitions, and none for a collection outside the workflow', () => {
    const plain = buildAdminSchema({ ...sources, workflows: undefined })
    expect(plain.collections.every((collection) => collection.transitions === undefined)).toBe(true)
    expect(build().collections.find((collection) => collection.name === 'settings')?.transitions).toBeUndefined()
  })
})

describe('the admin schema and actions on many entries', () => {
  const bulkOf = (name: string, overrides: Partial<Parameters<typeof buildAdminSchema>[0]> = {}) =>
    buildAdminSchema({ ...sources, ...overrides }).collections.find((collection) => collection.name === name)?.bulk

  it('names per collection the route that starts each action as a job', () => {
    expect(bulkOf('pages')).toEqual({
      publish: { method: 'POST', path: '/admin/pages/bulk/publish' },
      unpublish: { method: 'POST', path: '/admin/pages/bulk/unpublish' },
      delete: { method: 'POST', path: '/admin/pages/bulk/delete' },
      restore: { method: 'POST', path: '/admin/pages/bulk/restore' },
    })
    expect(bulkOf('settings')).toBeUndefined()
  })

  it('leaves out an action the caller may not start, and the whole map when none is left', () => {
    expect(Object.keys(bulkOf('pages', { access: { startBulkPageDelete: 'denied' } }) ?? {})).toEqual([
      'publish',
      'unpublish',
      'restore',
    ])
    expect(
      bulkOf('pages', {
        access: {
          startBulkPagePublish: 'denied',
          startBulkPageUnpublish: 'denied',
          startBulkPageDelete: 'denied',
          startBulkPageRestore: 'denied',
        },
      }),
    ).toBeUndefined()
  })

  it('names no restore for a collection without a trash, whatever routes a project adds', () => {
    expect(
      Object.keys(bulkOf('pages', { features: sources.features.filter((feature) => feature !== 'trash') }) ?? {}),
    ).toEqual(['publish', 'unpublish', 'delete'])
  })

  it('has no such map without the feature', () => {
    expect(
      bulkOf('pages', { triggers: triggers.filter((trigger) => !trigger.pipeline.startsWith('startBulk')) }),
    ).toBeUndefined()
  })

  it('names the route that starts each action on files as a job beside the collections, and only what the caller may start', () => {
    const mediaBulk = (overrides: Partial<Parameters<typeof buildAdminSchema>[0]> = {}) =>
      buildAdminSchema({ ...sources, ...overrides }).mediaBulk
    expect(mediaBulk()).toEqual({
      move: { method: 'POST', path: '/admin/media/bulk/move' },
      delete: { method: 'POST', path: '/admin/media/bulk/delete' },
    })
    expect(Object.keys(mediaBulk({ access: { startBulkMediaDelete: 'denied' } }) ?? {})).toEqual(['move'])
    expect(mediaBulk({ access: { startBulkMediaDelete: 'denied', startBulkMediaMove: 'denied' } })).toBeUndefined()
    expect(
      mediaBulk({ triggers: triggers.filter((trigger) => !trigger.pipeline.startsWith('startBulk')) }),
    ).toBeUndefined()
  })

  it('keeps the start routes out of the global capabilities, which hold the routes of the jobs', () => {
    const globals = Object.keys(schema.capabilities).filter((name) => /bulk/i.test(name))
    expect(globals.sort()).toEqual(['cancelBulkJob', 'listBulkJobs', 'readBulkJob', 'removeBulkJob', 'retryBulkJob'])
  })
})

describe('the admin schema and presence in lists', () => {
  it('says whether lists show who is editing, also to a caller who may run no route of it', () => {
    const peek = { method: 'GET', path: '/admin/settings/presence', pipeline: 'peekSettingsPresence' }
    expect(buildAdminSchema({ ...sources, triggers: [...triggers, peek], access: {} }).presenceInLists).toBe(true)
    expect(
      buildAdminSchema({
        ...sources,
        triggers: triggers.filter((trigger) => !trigger.pipeline.startsWith('peek')),
        access: {},
      }).presenceInLists,
    ).toBeUndefined()
  })

  it('says so as long as any collection has its read, also where the one of settings is left out', () => {
    const peek = { method: 'GET', path: '/admin/pages/presence', pipeline: 'peekPagePresence' }
    const without = triggers.filter((trigger) => !trigger.pipeline.startsWith('peek'))
    expect(buildAdminSchema({ ...sources, triggers: [...without, peek], access: {} }).presenceInLists).toBe(true)
  })
})
