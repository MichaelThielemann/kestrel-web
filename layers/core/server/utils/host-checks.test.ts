import { describe, expect, it } from 'vitest'
import type { BootProblem, Manifest } from '@michaelthielemann/kestrel'
import { checkPreset } from '../../pipelines/checkPreset'
import { presetSchemas } from '#kestrel/pipelines'
import { layerBootInput, validateOutputSetting } from './boot-input'
import { layerHostProblems, type LayerHostCheckInput } from './host-checks'

const VALIDATE = '@michaelthielemann/kestrel-validate-jsonschema'

const bootstrapTriggers = [
  { method: 'POST', path: '/login', pipeline: 'login' },
  { method: 'POST', path: '/logout', pipeline: 'logout' },
  { method: 'GET', path: '/me', pipeline: 'me' },
]

function manifest(overrides: Partial<Manifest> = {}): Manifest {
  return {
    core: { version: '0.0.0' },
    contracts: [],
    modules: [],
    steps: [],
    pipelines: [],
    triggers: { http: bootstrapTriggers, events: [], crons: [] },
    warnings: [],
    ...overrides,
  }
}

function input(overrides: Partial<LayerHostCheckInput> = {}): LayerHostCheckInput {
  return {
    configModules: [],
    modules: {},
    pipelines: [],
    collectionsUi: {},
    presetProblems: [],
    bootErrors: [],
    complete: false,
    ...overrides,
  }
}

describe('layerHostProblems', () => {
  it('reports nothing for a project whose boot routes, model and preset agree', () => {
    expect(layerHostProblems(input({ manifest: manifest() }))).toEqual([])
  })

  it('reports every preset problem as an error with its code and pipeline', () => {
    const problems = layerHostProblems(
      input({
        presetProblems: [
          {
            code: 'preset/unknown-override',
            pipeline: 'updateThing',
            message: 'overrides names updateThing, which the preset does not define',
          },
        ],
      }),
    )
    expect(problems).toEqual([
      {
        code: 'preset/unknown-override',
        severity: 'error',
        owner: 'kestrel-web',
        pipeline: 'updateThing',
        reason: 'overrides names updateThing, which the preset does not define',
      },
    ])
  })

  it('keeps the fix of a preset problem apart from its cause', () => {
    const problems = layerHostProblems(
      input({ presetProblems: [{ code: 'preset/relation-many', message: 'preset: a cause', hint: 'a fix' }] }),
    )
    expect(problems).toEqual([
      {
        code: 'preset/relation-many',
        severity: 'error',
        owner: 'kestrel-web',
        reason: 'preset: a cause',
        hint: 'a fix',
      },
    ])
  })

  it('reports every preset warning as a warning with its code', () => {
    const message =
      'preset: feature "references" needs schema "pages.body" in references-default config – set schemas: referenceSchemas(…) on the entry'
    const problems = layerHostProblems(
      input({ presetWarnings: [{ code: 'preset/references-needs-schemas', message }] }),
    )
    expect(problems).toEqual([
      { code: 'preset/references-needs-schemas', severity: 'warning', owner: 'kestrel-web', reason: message },
    ])
  })

  it('reports an override that drops a guard step and a module list without ratelimit-memory as errors, naming the pipeline', () => {
    const modules = [
      'authn-multi',
      'authz-roles',
      'content-default',
      'media-default',
      'events-inmemory',
      'events-direct',
    ].map((name) => ({ use: `@michaelthielemann/kestrel-${name}` }))
    const { problems, warnings } = checkPreset({
      modules: [...modules, { use: VALIDATE, config: { schemas: { 'pages.body': 'x' } } }],
      features: [],
      overrides: { listUsers: ['authn.requireUser', 'authn.listUsers'] },
    })
    expect(warnings).toEqual([])
    const reported = layerHostProblems(input({ presetProblems: problems }))
    expect(reported.map(({ code, severity, pipeline }) => ({ code, severity, pipeline }))).toEqual([
      { code: 'preset/missing-ratelimit', severity: 'error', pipeline: undefined },
      { code: 'preset/override-drops-guard', severity: 'error', pipeline: 'listUsers' },
    ])
  })

  it('reports every fieldLayout problem of the collections UI as an error', () => {
    const message =
      'collections: "news" fieldLayout does not name "teaser". The editor shows only the fields a layout names'
    expect(layerHostProblems(input({ layoutProblems: [message] }))).toEqual([
      { code: 'collection-layout', severity: 'error', owner: 'kestrel-web', reason: message },
    ])
  })

  it('reports every fieldLayout gap of a block as an error', () => {
    const message = 'Banner.vue: fieldLayout does not name "subtitle". The editor shows only the fields a layout names'
    expect(layerHostProblems(input({ blockLayoutProblems: [message] }))).toEqual([
      { code: 'block-layout', severity: 'error', owner: 'kestrel-web', reason: message },
    ])
  })

  it('reports a block schema that left its lock file as an error', () => {
    const message = 'The block schema left schemas/pages.body.lock.json:\n  - block "teaser" was removed'
    expect(layerHostProblems(input({ blockLockProblems: [message] }))).toEqual([
      { code: 'block-lock', severity: 'error', owner: 'kestrel-web', reason: message },
    ])
  })

  it('reports a lock file that only a migration holds up as a warning', () => {
    const message = 'schemas/pages.body.lock.json is behind the blocks'
    expect(layerHostProblems(input({ blockLockWarnings: [message] }))).toEqual([
      { code: 'block-lock', severity: 'warning', owner: 'kestrel-web', reason: message },
    ])
  })

  it('reports a site-default config that disagrees with shared/model', () => {
    const configModules = [
      {
        use: '@michaelthielemann/kestrel-site-default',
        config: { prefixPrimary: false, routes: { pages: { home: 'start' } } },
      },
    ]
    const problems = layerHostProblems(input({ configModules, siteModel: { prefixPrimary: true, homeSlug: 'start' } }))
    expect(problems.map((p) => p.code)).toEqual(['site-model'])
    expect(problems[0]?.reason).toContain('prefixPrimary')
  })

  it('reports a collection of shared/data.ts without data files as an error, and data files it does not name as a warning', () => {
    const configModules = [
      {
        use: '@michaelthielemann/kestrel-delivery-static',
        config: { types: {}, data: { collections: { team: { fields: ['name'] } } } },
      },
    ]
    const found = (...names: string[]) =>
      layerHostProblems(
        input({ configModules, siteData: { collections: Object.fromEntries(names.map((name) => [name, {}])) } }),
      ).map(({ code, severity, reason }) => [code, severity, reason.split(',')[0]])
    expect(found('team', 'hours')).toEqual([['site-data', 'error', 'shared/data.ts names hours']])
    expect(found()).toEqual([['site-data', 'warning', 'delivery-static writes data files of team']])
    expect(found('team')).toEqual([])
  })

  it('reports an admin bootstrap pipeline bound to another route', () => {
    const http = [bootstrapTriggers[0]!, bootstrapTriggers[1]!, { method: 'GET', path: '/whoami', pipeline: 'me' }]
    const problems = layerHostProblems(input({ manifest: manifest({ triggers: { http, events: [], crons: [] } }) }))
    expect(problems.map((p) => p.code)).toEqual(['admin-bootstrap'])
    expect(problems[0]?.reason).toContain('"GET /whoami"')
  })

  it('checks the media routes only when every module and pipeline was checked', () => {
    expect(layerHostProblems(input({ manifest: manifest() }))).toEqual([])
    const problems = layerHostProblems(input({ manifest: manifest(), complete: true }))
    expect(problems.map((p) => p.code)).toEqual(['media-paths'])
  })

  it('leaves a loaded module that no config entry lists out of the status filter', () => {
    const content = { name: 'content/default' }
    const problems = layerHostProblems(
      input({
        modules: { '@michaelthielemann/kestrel-content-default': content },
        configModules: [],
        manifest: manifest({
          steps: [{ name: 'content.list', module: 'content/default', factory: false, description: {} }],
        }),
      }),
    )
    expect(problems).toEqual([])
  })

  describe("a pipeline of your own that asks for the default language's values of a page", () => {
    const contentTypes = { pages: { kind: 'multi' as const, fields: {} }, team: { kind: 'multi' as const, fields: {} } }
    const http = [...bootstrapTriggers, { method: 'GET', path: '/teaser', pipeline: 'teaser' }]
    const run = (steps: string[], triggers = http, presetProblems: LayerHostCheckInput['presetProblems'] = []) =>
      layerHostProblems(
        input({
          contentTypes,
          presetProblems,
          pipelines: [{ name: 'teaser', steps }],
          manifest: manifest({ triggers: { http: triggers, events: [], crons: [] } }),
        }),
      ).filter(({ code }) => code === 'preset/page-fallback')

    it.each(['site.resolve:pages?fallback=true', 'content.get:pages?fallback=true'])(
      'reports %s as an error with its fix',
      (step) => {
        const [problem, ...more] = run(['authn.identifyUser', step])
        expect(more).toEqual([])
        expect(problem).toMatchObject({
          severity: 'error',
          owner: 'kestrel-web',
          pipeline: 'teaser',
          hint: 'remove fallback=true from the step',
        })
        expect(problem?.reason).toContain(`"teaser" runs "${step}"`)
      },
    )

    it('leaves one behind a login, one no HTTP trigger reaches and a collection without pages', () => {
      expect(run(['authn.requireUser', 'content.get:pages?fallback=true'])).toEqual([])
      expect(run(['content.get:pages?fallback=true'], bootstrapTriggers)).toEqual([])
      expect(run(['content.list:team?fallback=true'])).toEqual([])
    })

    it('reports a pipeline once that the preset has reported', () => {
      expect(
        run(['site.resolve:pages?fallback=true'], http, [
          { code: 'preset/page-fallback', pipeline: 'teaser', message: 'named by the preset' },
        ]),
      ).toHaveLength(1)
    })
  })

  describe('the status filter of a pipeline of your own', () => {
    const content = { name: 'content/default' }
    const news = {
      kind: 'multi',
      fields: { title: { type: 'text' }, status: { type: 'enum', options: ['draft', 'published'] } },
    }
    const configModules = [{ use: '@michaelthielemann/kestrel-content-default', config: { types: { news } } }]
    const owner = { steps: [{ name: 'content.list', module: 'content/default', factory: false, description: {} }] }
    const http = [...bootstrapTriggers, { method: 'GET', path: '/latest-news', pipeline: 'latestNews' }]
    const latestNews = { name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news'] }
    const run = (
      pipelines: LayerHostCheckInput['pipelines'],
      triggers = http,
      collectionsUi: LayerHostCheckInput['collectionsUi'] = {},
    ) =>
      layerHostProblems(
        input({
          modules: { '@michaelthielemann/kestrel-content-default': content },
          configModules,
          pipelines,
          collectionsUi,
          manifest: manifest({ ...owner, triggers: { http: triggers, events: [], crons: [] } }),
        }),
      )

    it('reports it as a status-filter error', () => {
      const problems = run([latestNews])
      expect(problems).toHaveLength(1)
      expect(problems[0]).toMatchObject({ code: 'status-filter', severity: 'error', owner: 'kestrel-web' })
      expect(problems[0]?.reason).toContain('pipeline "latestNews" runs "content.list:news"')
    })

    it('reports it in the same error as a preset pipeline', () => {
      const listNews = { name: 'listNews', steps: ['authn.identifyUser', 'content.list:news'] }
      const problems = run([listNews, latestNews], [...http, { method: 'GET', path: '/news', pipeline: 'listNews' }])
      expect(problems.map((p) => `${p.code}:${p.severity}`)).toEqual(['status-filter:error'])
      expect(problems[0]?.reason).toContain('pipeline "listNews"')
      expect(problems[0]?.reason).toContain('pipeline "latestNews"')
    })

    it('reports nothing for a step with the filter', () => {
      expect(
        run([{ name: 'latestNews', steps: ['authn.identifyUser', 'content.list:news?status=published'] }]),
      ).toEqual([])
    })

    it('warns about an unfilteredPipelines name that no HTTP trigger reaches', () => {
      const problems = run([latestNews], http, { news: { unfilteredPipelines: ['latestNews', 'ghost'] } })
      expect(problems).toHaveLength(1)
      expect(problems[0]).toMatchObject({ code: 'status-filter', severity: 'warning' })
      expect(problems[0]?.reason).not.toContain('pipeline "latestNews"')
      expect(problems[0]?.reason).toContain('unfilteredPipelines names "ghost"')
    })

    it('stays silent for a pipeline no HTTP trigger reaches, one behind authn.requireUser and one the collection names', () => {
      expect(run([latestNews], bootstrapTriggers)).toEqual([])
      expect(run([{ name: 'latestNews', steps: ['authn.requireUser', 'content.list:news'] }])).toEqual([])
      expect(run([latestNews], http, { news: { unfilteredPipelines: ['latestNews'] } })).toEqual([])
    })
  })

  it('reports a field the collection UI shows as a link that the write pipelines do not check', () => {
    const content = { name: 'content/default' }
    const configModules = [
      {
        use: '@michaelthielemann/kestrel-content-default',
        config: { types: { news: { kind: 'multi', fields: { cta: { type: 'json' } } } } },
      },
    ]
    const pipelines = [{ name: 'createNews', steps: ['authn.requireUser', 'content.create:news'] }]
    const collectionsUi = { news: { fieldOverrides: { cta: { type: 'link' } } } }
    const problems = layerHostProblems(
      input({
        modules: { '@michaelthielemann/kestrel-content-default': content },
        configModules,
        pipelines,
        collectionsUi,
        manifest: manifest({
          steps: [{ name: 'content.list', module: 'content/default', factory: false, description: {} }],
        }),
      }),
    )
    expect(problems.map((p) => p.code)).toEqual(['link-check'])
    expect(problems[0]?.reason).toContain('validate.check:news.cta')
  })

  it('fails a project whose schema check gives a date range field another mode than the served collection UI', () => {
    const contentTypes = {
      news: { kind: 'multi' as const, fields: { title: { type: 'text' }, hours: { type: 'dateRange' } } },
    }
    const collectionsUi = { news: { fieldOverrides: { hours: { options: { mode: 'time' } } } } }
    const configModules = [
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: presetSchemas({ features: [], collections: contentTypes }) },
      },
    ]
    const problems = layerHostProblems(input({ configModules, collectionsUi, contentTypes, fieldTypes: {} }))
    expect(problems.map((p) => p.code)).toEqual(['date-range-schema'])
    expect(problems[0]).toMatchObject({ severity: 'error', owner: 'kestrel-web' })
    expect(problems[0]?.reason).toContain('news.hours')
    const matching = [
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: presetSchemas({ features: [], collections: contentTypes, collectionsUi }) },
      },
    ]
    expect(layerHostProblems(input({ configModules: matching, collectionsUi, contentTypes, fieldTypes: {} }))).toEqual(
      [],
    )
  })

  it('reports a zone field that names no timeZone field of the collection, one error per field with its code', () => {
    const contentTypes = {
      events: {
        kind: 'multi' as const,
        fields: {
          starts: { type: 'date' },
          ends: { type: 'date' },
          period: { type: 'dateRange' },
          label: { type: 'text' },
          zone: { type: 'timeZone' },
        },
      },
    }
    const collectionsUi = {
      events: {
        fieldOverrides: {
          starts: { options: { zoneField: 'zone' } },
          ends: { options: { zoneField: 'gone' } },
          period: { options: { zoneField: 'label' } },
        },
      },
    }
    const problems = layerHostProblems(input({ contentTypes, collectionsUi, fieldTypes: {} }))
    expect(problems.map((p) => [p.code, p.severity, p.owner])).toEqual([
      ['zone-field-missing', 'error', 'kestrel-web'],
      ['zone-field-type', 'error', 'kestrel-web'],
    ])
    expect(problems[0]?.reason).toContain('"ends"')
    expect(problems[1]?.reason).toContain('"period"')
  })

  it("skips the date range comparison without the project's field types", () => {
    const contentTypes = { news: { kind: 'multi' as const, fields: { hours: { type: 'dateRange' } } } }
    const collectionsUi = { news: { fieldOverrides: { hours: { options: { mode: 'time' } } } } }
    const configModules = [
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: presetSchemas({ features: [], collections: contentTypes }) },
      },
    ]
    expect(layerHostProblems(input({ configModules, collectionsUi, contentTypes }))).toEqual([])
  })

  it('adds the pipeline entry hint as a warning for a trigger on a pipeline that was not loaded', () => {
    const bootErrors: BootProblem[] = [
      { code: 'unknown-trigger-pipeline', owner: 'kestrel', reason: 'trigger references unknown pipeline "greet"' },
      {
        code: 'duplicate-route',
        owner: 'kestrel',
        reason: 'http triggers for pipelines "a" and "b" both resolve to "GET /x"',
      },
    ]
    const problems = layerHostProblems(input({ bootErrors }))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({
      code: 'pipeline-entry-hint',
      severity: 'warning',
      owner: 'kestrel-web',
      module: 'kestrel',
    })
    expect(problems[0]?.reason).toContain('pipelines/index.ts')
  })

  it('adds the field grant fix as a warning for an uncut grant authz/roles refuses', () => {
    const bootErrors: BootProblem[] = [
      {
        code: 'config-invalid',
        owner: 'authz/roles',
        reason: 'anonymousFields grants fields of "news", but no pipeline ends with authz.fields:news',
      },
      {
        code: 'config-invalid',
        owner: 'content/default',
        reason: 'anonymousFields grants fields of "news", but no pipeline ends with authz.fields:news',
      },
    ]
    const problems = layerHostProblems(input({ bootErrors }))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ code: 'field-grant-hint', severity: 'warning', module: 'authz/roles' })
    expect(problems[0]?.reason).toContain('"news": pass the same exclude and overrides')
  })
})

describe('layerBootInput', () => {
  it('replaces a validate-jsonschema schema the build bundled and leaves the rest of the input alone', () => {
    const config = {
      modules: [
        { use: VALIDATE, config: { schemas: { page: './schemas/page.json' } } },
        { use: '@michaelthielemann/kestrel-content-default' },
      ],
    }
    const bundled = { type: 'object' }
    const result = layerBootInput({
      config,
      modules: {},
      pipelines: [],
      bundledSchemas: { mode: 'bundled', schemas: { page: bundled } },
    })
    expect(result.config.modules[0]?.config).toEqual({ schemas: { page: bundled } })
    expect(result.config.modules[1]).toEqual({ use: '@michaelthielemann/kestrel-content-default' })
    expect(config.modules[0]?.config).toEqual({ schemas: { page: './schemas/page.json' } })
  })

  it('validates step output only when the source asks for it', () => {
    const source = {
      config: { modules: [] },
      modules: {},
      pipelines: [],
      bundledSchemas: { mode: 'bundled' as const, schemas: {} },
    }
    expect(layerBootInput(source).validateOutput).toBe(false)
    expect(layerBootInput({ ...source, validateOutput: false }).validateOutput).toBe(false)
    expect(layerBootInput({ ...source, validateOutput: true }).validateOutput).toBe(true)
  })

  it('validates step output in the dev server unless KESTREL_VALIDATE_OUTPUT is 0, and never in a production build', () => {
    expect(validateOutputSetting(true, {})).toBe(true)
    expect(validateOutputSetting(true, { KESTREL_VALIDATE_OUTPUT: '1' })).toBe(true)
    expect(validateOutputSetting(true, { KESTREL_VALIDATE_OUTPUT: '' })).toBe(true)
    expect(validateOutputSetting(true, { KESTREL_VALIDATE_OUTPUT: '0' })).toBe(false)
    expect(validateOutputSetting(false, {})).toBe(false)
    expect(validateOutputSetting(false, { KESTREL_VALIDATE_OUTPUT: '1' })).toBe(false)
  })
})
