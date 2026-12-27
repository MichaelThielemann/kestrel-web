import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { publishedDataFields } from '@michaelthielemann/kestrel-delivery-static/impl'
import { defineCollectionData } from '../collection-data/index'
import type { CollectionData } from '../collection-data/index'
import type { CollectionUi } from '../collections-ui/index'
import type { ContentModelType } from '../app/types/site-model'
import { anonymousFieldGrants, checkPreset, definePreset, delaysFor, lanesFor, presetModuleConfig } from './index'
import type { Feature, ModuleEntry } from './index'
import type { PresetModuleConfigOptions } from './config'

const DATA_DIR = '/srv/kestrel/data'
const DELIVERY = '@michaelthielemann/kestrel-delivery-static'
const QUEUE = '@michaelthielemann/kestrel-events-queue'
const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const status = { type: 'enum' as const, options: ['draft', 'published'], required: true, localized: true }

const fieldTypes = {
  address: {
    storage: 'json',
    schema: {
      type: 'object',
      properties: { street: { type: 'string' }, town: { type: 'string' } },
      additionalProperties: false,
    },
  },
} as const

const types = {
  settings: { kind: 'single', fields: { title: { type: 'text', localized: true } } },
  pages: {
    kind: 'multi',
    fields: {
      slug: { type: 'slug', required: true, localized: true },
      title: { type: 'text', required: true, localized: true },
      body: { type: 'json', localized: true },
      status,
    },
  },
  blog: {
    kind: 'multi',
    mount: true,
    fields: {
      slug: { type: 'slug', required: true, localized: true },
      title: { type: 'text', required: true, localized: true },
      body: { type: 'json', localized: true },
      status,
    },
  },
  departments: {
    kind: 'multi',
    fields: { name: { type: 'text', required: true, localized: true }, phone: { type: 'text' } },
  },
  team: {
    kind: 'multi',
    fields: {
      name: { type: 'text', required: true },
      role: { type: 'text', localized: true },
      bio: { type: 'richtext', localized: true },
      phone: { type: 'text' },
      active: { type: 'boolean' },
      away: { type: 'dateRange' },
      desk: { type: 'address' },
      hours: { type: 'json' },
      photo: { type: 'ref', to: 'media' },
      profile: { type: 'ref', to: 'pages' },
      department: { type: 'ref', to: 'departments' },
      status,
    },
  },
} satisfies Record<string, ContentModelType<keyof typeof fieldTypes>>

const collectionsUi: Record<string, CollectionUi> = {
  pages: { label: { singular: { en: 'Page', de: 'Seite' }, plural: { en: 'Pages', de: 'Seiten' } }, editor: 'blocks' },
  blog: { label: { singular: { en: 'Post', de: 'Beitrag' }, plural: 'Blog' }, editor: 'blocks' },
  departments: {
    label: { singular: { en: 'Department', de: 'Abteilung' }, plural: { en: 'Departments', de: 'Abteilungen' } },
  },
  team: {
    label: { singular: { en: 'Person', de: 'Person' }, plural: { en: 'People', de: 'Personen' } },
    fieldOverrides: {
      hours: {
        type: 'repeater',
        options: {
          fields: {
            day: { type: 'text' },
            slots: { type: 'repeater', options: { fields: { from: { type: 'text' } } } },
          },
        },
      },
    },
  },
}

const features: Feature[] = ['references', 'delivery', 'images']
const queued: Feature[] = [...features, 'eventsQueue']

type Extra = Partial<PresetModuleConfigOptions>

function options(data: CollectionData | undefined, extra: Extra = {}): PresetModuleConfigOptions {
  return {
    dataDir: DATA_DIR,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(DATA_DIR, 'blobs') } },
    model: { locales: ['de', 'en'], defaultLocale: 'de', types },
    features,
    fieldTypes,
    collectionsUi,
    media: { deniedTypes: ['image/svg+xml'] },
    roles: {
      roles: { admin: ['*'] },
      anonymous: ['pages.read', 'blog.read', 'team.read', 'departments.read', 'settings.read', 'media.read'],
    },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    ...(data === undefined ? {} : { data }),
    ...extra,
  }
}

function configOf(modules: readonly ModuleEntry[], use: string): Record<string, unknown> {
  const entry = modules.find(
    (candidate) => candidate.use === use || candidate.use === `@michaelthielemann/kestrel-${use}`,
  )
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null ? { ...config } : {}
}

function check(
  modules: readonly ModuleEntry[],
  data: CollectionData | undefined,
  chosen: readonly Feature[] = features,
) {
  return checkPreset({
    modules,
    features: chosen,
    collections: types,
    collectionsUi,
    fieldTypes,
    ...(data === undefined ? {} : { data }),
  })
}

function dataProblems(
  data: CollectionData,
  extra: Extra = {},
  given: CollectionData | undefined = data,
): { code: string; message: string }[] {
  const { problems } = check(presetModuleConfig(options(data, extra)), given, extra.features ?? features)
  return problems
    .filter((problem) => problem.code.startsWith('preset/data-'))
    .map(({ code, message }) => ({ code, message }))
}

function without<Entry extends string>(grants: readonly string[], ...left: Entry[]): string[] {
  return grants.filter((grant) => !(left as string[]).includes(grant))
}

const PUBLIC = ['pages.read', 'blog.read', 'settings.read', 'media.read']
const roles = (anonymous: string[], anonymousFields?: Record<string, string[]>) => ({
  roles: { roles: { admin: ['*'] }, anonymous, ...(anonymousFields === undefined ? {} : { anonymousFields }) },
})

beforeEach(() => {
  vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.org')
  vi.stubEnv('KESTREL_ROBOTS_POLICY', 'allow')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the preset without data files', () => {
  it('configures none, reserves no folder and composes nothing for them', () => {
    const modules = presetModuleConfig(options(undefined))
    expect(configOf(modules, DELIVERY)).not.toHaveProperty('data')
    for (const name of ['delivery-static', 'site-default'])
      expect(configOf(modules, name).reservedPaths, name).not.toContain('/_data')
    const names = check(modules, undefined).preset.pipelines.map((pipeline) => pipeline.name)
    expect(names).not.toContain('serveData')
    expect(names).not.toContain('refreshData')
    expect(lanesFor(queued)).not.toHaveProperty('data')
    expect(delaysFor(queued)).not.toHaveProperty('refreshData')
  })
})

describe('the preset with data files', () => {
  const data = defineCollectionData(
    types,
    {
      team: {
        fields: ['name', 'role', 'photo', 'department.name', 'away', 'hours[].day'],
        sort: ['name'],
        where: { active: true },
        itemsPerFile: 500,
        fallback: true,
      },
      departments: { fields: ['name'] },
      blog: { fields: ['title'] },
    },
    { warnBytes: 1024 },
  )

  it("hands delivery-static the named fields, with the live state of each collection's workflow", () => {
    expect(configOf(presetModuleConfig(options(data)), DELIVERY).data).toEqual({
      warnBytes: 1024,
      collections: {
        team: {
          liveWhen: { active: true, status: 'published' },
          fields: ['name', 'role', 'photo', 'department.name', 'away.from', 'away.to', 'hours[].day'],
          sort: ['name'],
          itemsPerFile: 500,
          fallback: true,
        },
        departments: { liveWhen: {}, fields: ['name'] },
        blog: { liveWhen: { status: 'published' }, fields: ['title'] },
      },
    })
  })

  it('reserves the folder of the files for them', () => {
    const modules = presetModuleConfig(
      options(data, {
        features: [...features, 'redirects'],
        model: {
          locales: ['de', 'en'],
          defaultLocale: 'de',
          types: { ...types, redirects: { kind: 'single', fields: { rules: { type: 'json' } } } },
        },
      }),
    )
    for (const name of ['delivery-static', 'site-default', 'redirects-default'])
      expect(configOf(modules, name).reservedPaths, name).toContain('/_data')
  })

  it('serves the files with the field cut and the headers of the other exported files', () => {
    const modules = presetModuleConfig(options(data))
    const { preset, problems } = check(modules, data)
    expect(problems).toEqual([])
    expect(pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === 'serveData')?.steps ?? [])).toEqual([
      'delivery.readData',
      'authz.fields:indexFile?shape=file',
    ])
    expect(preset.triggers).toContainEqual({ http: 'GET /_data/:collection/:file', pipeline: 'serveData' })
  })

  it('exports in a lane of its own when the queue runs the delivery, and leaves it to the background loop without one', () => {
    expect(
      check(presetModuleConfig(options(data)), data).preset.pipelines.map((pipeline) => pipeline.name),
    ).not.toContain('refreshData')
    const modules = presetModuleConfig(options(data, { features: queued }))
    const { preset, problems } = check(modules, data, queued)
    expect(problems).toEqual([])
    expect(pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === 'refreshData')?.steps ?? [])).toContain(
      'delivery.exportData',
    )
    expect(preset.triggers).toContainEqual({ event: 'delivery.dataStale', pipeline: 'refreshData' })
    expect(configOf(modules, QUEUE).lanes).toMatchObject({ data: ['refreshData'] })
    expect(configOf(modules, QUEUE).delayMs).toMatchObject({ refreshData: 1000 })
  })

  it('refuses a queue that runs the export of the data files with other work', () => {
    const modules = presetModuleConfig(options(data, { features: queued })).map((entry) =>
      entry.use === QUEUE
        ? {
            use: entry.use,
            config: {
              ...configOf([entry], QUEUE),
              lanes: {
                ...lanesFor(queued),
                indexes: ['refreshIndexes'],
                pages: ['republishOutput', 'refreshLlms'],
                mixed: ['refreshData', 'purgeEvents'],
              },
            },
          }
        : entry,
    )
    expect(check(modules, data, queued).problems.map((problem) => problem.code)).toContain('preset/data-exports-lane')
  })

  it('needs the delivery feature', () => {
    expect(() => presetModuleConfig(options(data, { features: ['references'] }))).toThrow(
      /data names collections to publish, but the "delivery" feature is off.*\(fix: /,
    )
    expect(
      check(presetModuleConfig(options(data)), data, ['references']).problems.map((problem) => problem.code),
    ).toContain('preset/data-without-delivery')
  })

  it('says so when definePreset() gets the data files and the modules do not', () => {
    const [problem] = check(presetModuleConfig(options(undefined)), data).problems.filter(({ code }) =>
      code.startsWith('preset/data-'),
    )
    expect(problem).toMatchObject({ code: 'preset/data-not-configured' })
    expect(problem?.message).toMatch(/team, departments, blog.*\(fix: pass the same data to presetModuleConfig\(\)/)
  })

  it('warns when the modules get data files that definePreset() does not, for all of them or for one', () => {
    const notPassed = (given: CollectionData | undefined) =>
      check(presetModuleConfig(options(data)), given).warnings.filter(({ code }) => code === 'preset/data-not-passed')
    const passed = (given: CollectionData | undefined) => notPassed(given).map(({ message }) => message)
    expect(notPassed(undefined).map(({ hint }) => hint)).toEqual([
      'pass the same data to definePreset() as to presetModuleConfig(), or name them in shared/data.ts when a hand-written module list adds them',
    ])
    expect(passed(undefined)).toEqual([
      'preset: delivery-static publishes data files of team, departments, blog, which definePreset() does not get, so where and confirmPublic in shared/data.ts are not checked for them',
    ])
    expect(passed(defineCollectionData(types, { team: { fields: ['name'] }, blog: { fields: ['title'] } }))).toEqual([
      expect.stringContaining('data files of departments, which'),
    ])
    expect(passed(data)).toEqual([])
  })

  it('stops when serveData is excluded, since a page would be rendered without the entries it lists', () => {
    const excluded = (given: CollectionData | undefined) =>
      checkPreset({
        modules: presetModuleConfig(options(given)),
        features,
        collections: types,
        collectionsUi,
        fieldTypes,
        ...(given === undefined ? {} : { data: given }),
        exclude: ['serveData'],
      }).problems.filter(({ code }) => code.startsWith('preset/data-'))
    expect(excluded(data)).toEqual([
      {
        code: 'preset/data-route-excluded',
        pipeline: 'serveData',
        message:
          'preset: exclude names "serveData", which answers the data files of team, departments, blog, so the server renders a page that lists them without the entries and the export refuses it (fix: take "serveData" out of exclude, answer the route with a pipeline of your own through overrides, or remove data from presetModuleConfig() and definePreset())',
      },
    ])
    expect(excluded(undefined)).toEqual([])
  })

  it('accepts a pipeline of the project that answers the data files through overrides', () => {
    const { problems, preset } = checkPreset({
      modules: presetModuleConfig(options(data)),
      features,
      collections: types,
      collectionsUi,
      fieldTypes,
      data,
      overrides: { serveData: ['delivery.readData'] },
    })
    expect(problems.filter(({ code }) => code === 'preset/data-route-excluded')).toEqual([])
    expect(preset.pipelines.find(({ name }) => name === 'serveData')?.steps).toEqual(['delivery.readData'])
  })
})

describe('when an entry is public', () => {
  it("refuses a condition of its own on the workflow's field", () => {
    const [problem] = dataProblems(
      defineCollectionData(types, { team: { fields: ['name'], where: { status: 'draft' } } }),
    )
    expect(problem?.code).toBe('preset/data-live-differs')
    expect(problem?.message).toMatch(/team.*"status" is "draft".*"published"/)
  })

  it('refuses a hand-written module list that leaves the workflow out', () => {
    const data = defineCollectionData(types, { team: { fields: ['name'] } })
    const modules = presetModuleConfig(
      options(data, {
        overrides: { [DELIVERY]: { data: { collections: { team: { liveWhen: {}, fields: ['name'] } } } } },
      }),
    )
    expect(check(modules, data).problems.map((problem) => problem.code)).toContain('preset/data-live-differs')
  })
})

describe('a hand-written module list', () => {
  const data = defineCollectionData(types, {
    team: { fields: ['name'], where: { active: true, role: 'design' }, search: { title: 'name', page: '/team' } },
  })
  const written = (team: Record<string, unknown>, search?: Record<string, unknown>): ModuleEntry[] =>
    presetModuleConfig(options(data, { search: true })).map((entry) =>
      entry.use === DELIVERY
        ? {
            use: DELIVERY,
            config: {
              ...configOf([entry], DELIVERY),
              data: { collections: { team: { fields: ['name'], ...team } } },
              ...(search === undefined ? {} : { search }),
            },
          }
        : entry,
    )
  const liveWhen = { status: 'published', active: true, role: 'design' }
  const dataMessages = (found: { code: string; message: string }[]): [string, string][] =>
    found.filter(({ code }) => code.startsWith('preset/data-')).map(({ code, message }) => [code, message])

  it('stops when it publishes entries that where holds back', () => {
    expect(dataMessages(check(written({ liveWhen: { status: 'published', role: 'legal' } }), data).problems)).toEqual([
      [
        'preset/data-where-differs',
        'preset: the data files publish an entry of "team" whatever "active" is, although shared/data.ts holds it back unless it is true (fix: set liveWhen.active of data.collections.team to true in a hand-written module list, or pass the same data to presetModuleConfig())',
      ],
      [
        'preset/data-where-differs',
        'preset: the data files publish an entry of "team" when "role" is "legal", although shared/data.ts holds it back unless it is "design" (fix: set liveWhen.role of data.collections.team to "design" in a hand-written module list, or pass the same data to presetModuleConfig())',
      ],
    ])
    expect(dataMessages(check(written({ liveWhen }), data).problems)).toEqual([])
  })

  it('is warned about entries the site search was to find and does not', () => {
    const hints = (enabled: boolean) =>
      check(written({ liveWhen }, { enabled }), data)
        .warnings.filter(({ code }) => code.startsWith('preset/data-'))
        .map(({ hint }) => hint)
    expect(hints(true)).toEqual([
      'pass the same data to presetModuleConfig(), or list team in search.collections of a hand-written module list',
    ])
    expect(hints(false)).toEqual([
      'set search: true in presetModuleConfig(), or search.enabled of delivery-static in a hand-written module list; or remove search from team in shared/data.ts',
    ])
    expect(dataMessages(check(written({ liveWhen }, { enabled: true }), data).warnings)).toEqual([
      [
        'preset/data-search-not-configured',
        'preset: visitors do not find the entries of "team" in the site search, although shared/data.ts offers them: search.collections of delivery-static does not name the collection',
      ],
    ])
    expect(dataMessages(check(written({ liveWhen }, { enabled: false }), data).warnings)).toEqual([
      [
        'preset/data-search-off',
        'preset: visitors do not find the entries of "team" in the site search, although shared/data.ts offers them: delivery-static writes no search index',
      ],
    ])
    expect(dataMessages(check(written({ liveWhen }), data).warnings)).toEqual([])
  })
})

describe('a field visitors may not read through the API', () => {
  it('passes when the grants hold every named field', () => {
    const data = defineCollectionData(types, {
      team: { fields: ['name', 'photo', 'department.name', 'hours[].slots[].from', { whole: 'desk' }], sort: ['name'] },
      departments: { fields: ['name'] },
    })
    expect(dataProblems(data)).toEqual([])
    expect(
      check(presetModuleConfig(options(data)), data).notes.filter(({ code }) => code.startsWith('preset/data-')),
    ).toEqual([])
  })

  it('stops for a collection visitors have no public read of, with both ways out', () => {
    const data = defineCollectionData(types, { team: { fields: ['name', 'role'] } })
    const [problem, ...more] = dataProblems(data, roles(PUBLIC))
    expect(more).toEqual([])
    expect(problem?.code).toBe('preset/data-collection-not-granted')
    expect(problem?.message).toBe(
      'preset: shared/data.ts publishes name, role of "team" under /_data/, although visitors have no public read of "team" (fix: set confirmPublic: true on team in shared/data.ts when these fields may be public; or grant "team.read" in roles.anonymous, which opens every field roles.anonymousFields.team does not limit)',
    )
  })

  it('stops for a field the grant leaves out, by name, also as a part of a json field and as the order', () => {
    const data = defineCollectionData(types, {
      team: { fields: ['name', 'phone', 'hours[].day', 'hours[].slots[].from'], sort: ['role'] },
    })
    const [problem, ...more] = dataProblems(
      data,
      roles([...PUBLIC, 'team.read'], { team: ['id', 'name', 'hours[].day'] }),
    )
    expect(more).toEqual([])
    expect(problem?.code).toBe('preset/data-field-not-granted')
    expect(problem?.message).toBe(
      'preset: shared/data.ts publishes phone, hours[].slots[].from, role of "team" under /_data/, although roles.anonymousFields.team does not grant them (fix: take them out of team in shared/data.ts, or grant them; when they may be public in the data files only, name them there: confirmPublic: ["phone","hours[].slots[].from","role"])',
    )
  })

  it('stops for an image field when visitors may not read all of a media item the files carry', () => {
    const media = without(anonymousFieldGrants({ types }, features, PUBLIC).media ?? [], 'description', 'focus')
    const data = defineCollectionData(types, { team: { fields: ['name', 'photo'] } })
    const [problem, ...more] = dataProblems(data, roles([...PUBLIC, 'team.read'], { media }))
    expect(more).toEqual([])
    expect(problem?.code).toBe('preset/data-media-not-granted')
    expect(problem?.message).toMatch(
      /photo of "team".*description, focus of the file, although roles\.anonymousFields\.media does not grant them \(fix: .*confirmPublic: \["photo"\]/,
    )
    const [ungranted] = dataProblems(data, roles([...without(PUBLIC, 'media.read'), 'team.read']))
    expect(ungranted?.code).toBe('preset/data-media-not-granted')
  })

  it('starts once the publication is confirmed, and lists what is public beyond the grants', () => {
    const whole = defineCollectionData(types, { team: { fields: ['name', 'role'], confirmPublic: true } })
    const named = defineCollectionData(types, { team: { fields: ['name', 'phone'], confirmPublic: ['phone'] } })
    const grant = roles([...PUBLIC, 'team.read'], { team: ['id', 'name'] })
    expect(dataProblems(whole, roles(PUBLIC))).toEqual([])
    expect(dataProblems(named, grant)).toEqual([])
    expect(check(presetModuleConfig(options(whole, roles(PUBLIC))), whole).notes).toContainEqual({
      code: 'preset/data-public-beyond-grants',
      message:
        'preset: anyone can read name, role of "team" under /_data/, although visitors may not read them through the API; confirmPublic in shared/data.ts confirms it',
    })
    expect(
      check(presetModuleConfig(options(named, grant)), named)
        .notes.filter(({ code }) => code === 'preset/data-public-beyond-grants')
        .map(({ message }) => message),
    ).toEqual([expect.stringContaining('phone of "team"')])
  })

  it('does not take the confirmation of a collection for a field its grant withholds', () => {
    const data = defineCollectionData(types, { team: { fields: ['name', 'phone'], confirmPublic: true } })
    expect(
      dataProblems(data, roles([...PUBLIC, 'team.read'], { team: ['id', 'name'] })).map(({ code }) => code),
    ).toEqual(['preset/data-field-not-granted'])
  })

  it('warns about a confirmation that confirms nothing', () => {
    const data = defineCollectionData(types, {
      team: { fields: ['name'], confirmPublic: ['phone'] },
      departments: { fields: ['name'], confirmPublic: true },
    })
    const warnings = check(presetModuleConfig(options(data)), data)
      .warnings.filter(({ code }) => code === 'preset/data-confirm-unused')
      .map(({ message }) => message)
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toMatch(/phone of "team"/)
    expect(warnings[1]).toMatch(/"departments"/)
  })

  it('stops for a hand-written list of reserved paths without the folders of the files, once per module', () => {
    const data = defineCollectionData(types, { team: { fields: ['name'], confirmPublic: true } })
    const own = { reservedPaths: ['/api', '/admin', '/media'] }
    const modules = presetModuleConfig(
      options(data, {
        search: true,
        features: [...features, 'redirects'],
        overrides: {
          '@michaelthielemann/kestrel-site-default': own,
          '@michaelthielemann/kestrel-redirects-default': own,
        },
      }),
    )
    const messages = check(modules, data)
      .problems.filter(({ code }) => code === 'preset/export-path-not-reserved')
      .map(({ message }) => message)
    expect(messages).toEqual([
      'preset: site-default does not reserve "/_search" and "/_data", so a page can take the address of the exported search index and data files (fix: add them to reservedPaths of site-default; presetModuleConfig() does it when the override of site-default sets no reservedPaths)',
      'preset: redirects-default does not reserve "/_search" and "/_data", so a redirect can cover the address of the exported search index and data files (fix: add them to reservedPaths of redirects-default; presetModuleConfig() does it when the override of redirects-default sets no reservedPaths)',
    ])
    expect(
      check(presetModuleConfig(options(data, { search: true })), data).problems.map(({ code }) => code),
    ).not.toContain('preset/export-path-not-reserved')
    expect(
      check(
        presetModuleConfig(options(undefined, { overrides: { '@michaelthielemann/kestrel-site-default': own } })),
        undefined,
      ).problems.map(({ code }) => code),
    ).not.toContain('preset/export-path-not-reserved')
  })

  it('names the forgotten option when only definePreset() lacks the data files', () => {
    const data = defineCollectionData(types, { team: { fields: ['name'], confirmPublic: true } })
    const { problems } = check(presetModuleConfig(options(data, roles(PUBLIC))), undefined)
    expect(problems.find(({ code }) => code === 'preset/data-collection-not-granted')?.message).toMatch(
      /\(fix: pass the same data to definePreset\(\) as to presetModuleConfig\(\)/,
    )
  })
})

describe('what a data file cannot publish', () => {
  it('refuses a block tree of a collection without pages, whose hidden blocks would come along', () => {
    const model = {
      ...types,
      notes: { kind: 'single', fields: { title: { type: 'text' }, body: { type: 'json' } } },
    } as const
    const data = defineCollectionData(model, { notes: { fields: ['title', { whole: 'body' }] } })
    const ui: Record<string, CollectionUi> = {
      ...collectionsUi,
      notes: { label: { singular: 'Notes', plural: 'Notes' }, editor: 'blocks' },
    }
    const modules = presetModuleConfig(
      options(data, {
        model: { locales: ['de', 'en'], defaultLocale: 'de', types: model },
        collectionsUi: ui,
        ...roles([...PUBLIC, 'notes.read']),
      }),
    )
    const { problems } = checkPreset({ modules, features, collections: model, collectionsUi: ui, fieldTypes, data })
    expect(problems.find(({ code }) => code === 'preset/data-block-field')?.message).toMatch(/body of "notes"/)
  })

  it('refuses a member a repeater or a field type does not have', () => {
    const data = defineCollectionData(types, {
      team: {
        fields: ['name', 'hours[].dya', 'hours[].slots[].from', 'hours[].slots[].until', 'desk.street', 'desk.city'],
      },
    })
    const [problem, ...more] = dataProblems(data)
    expect(more).toEqual([])
    expect(problem?.code).toBe('preset/data-json-member')
    expect(problem?.message).toMatch(/hours\[\]\.dya, hours\[\]\.slots\[\]\.until, desk\.city of "team"/)
  })

  it('leaves a refusal of delivery-static to the boot', () => {
    const data = defineCollectionData(types, { team: { fields: ['name', 'name'] } })
    expect(dataProblems(data)).toEqual([])
  })
})

describe('the names of the site search', () => {
  const team = {
    fields: ['name', 'role', 'bio'],
    search: { title: 'name', text: ['role', 'bio'], page: '/team', anchor: 'team-{id}' },
  } as const
  const searched = (data: CollectionData | undefined, extra: Extra = {}) =>
    configOf(presetModuleConfig(options(data, { search: true, ...extra })), DELIVERY).search

  it('come from collectionsUi in every language of the site, with what shared/data.ts says about the entries', () => {
    expect(searched(defineCollectionData(types, { team }))).toEqual({
      enabled: true,
      collections: {
        pages: { label: { de: 'Seiten', en: 'Pages' } },
        blog: { label: { de: 'Blog', en: 'Blog' } },
        team: {
          label: { de: 'Personen', en: 'People' },
          title: 'name',
          text: ['role', 'bio'],
          page: '/team',
          anchor: 'team-{id}',
        },
      },
    })
  })

  it("are the project's own where it gives them, one language at a time", () => {
    const data = defineCollectionData(types, { team: { ...team, search: { ...team.search, label: { de: 'Team' } } } })
    expect(searched(data, { search: { labels: { blog: { en: 'News' } }, warnBytes: 10 } })).toMatchObject({
      warnBytes: 10,
      collections: { blog: { label: { de: 'Blog', en: 'News' } }, team: { label: { de: 'Team', en: 'People' } } },
    })
    expect(searched(data, { search: { labels: { blog: 'News' } } })).not.toHaveProperty('labels')
  })

  it('take the name of the base language for a regional one', () => {
    expect(searched(undefined, { model: { locales: ['de-AT', 'en'], defaultLocale: 'de-AT', types } })).toMatchObject({
      collections: { pages: { label: { 'de-AT': 'Seiten', en: 'Pages' } } },
    })
  })

  it('are left out while there is only one kind of hits', () => {
    const { blog: _blog, ...rest } = types
    expect(searched(undefined, { model: { locales: ['fr'], defaultLocale: 'fr', types: rest } })).toEqual({
      enabled: true,
    })
  })

  it('stop the start when a language has none', () => {
    const data = defineCollectionData(types, { team })
    expect(() => searched(data, { model: { locales: ['de', 'fr'], defaultLocale: 'de', types } })).toThrow(
      'presetModuleConfig: the site search has no name visitors could read for "pages" in "fr", "team" in "fr" (fix: add the language to search.labels for a collection with pages, to search.label in shared/data.ts for one without, or to label.plural in shared/collections-ui.ts)',
    )
  })

  it('say that the collection labels are missing altogether, and not that one of them is', () => {
    const { collectionsUi: _ui, ...rest } = options(defineCollectionData(types, { team }), { search: true })
    expect(() => presetModuleConfig(rest)).toThrow(
      'presetModuleConfig: the site search has no name visitors could read for "pages" in "de", "pages" in "en", "blog" in "de", "blog" in "en", "team" in "de", "team" in "en", because presetModuleConfig() gets no collectionsUi (fix: pass collectionsUi from shared/collections-ui.ts to presetModuleConfig(), as to definePreset(); a name that is not in its label.plural goes into search.labels, or into search.label in shared/data.ts for a collection without pages)',
    )
  })

  it('need one name on a site without languages', () => {
    const model = { types }
    expect(() => searched(undefined, { model })).toThrow(/"pages" \(fix: /)
    expect(searched(undefined, { model, search: { labels: { pages: 'Seiten' } } })).toMatchObject({
      collections: { pages: { label: { und: 'Seiten' } }, blog: { label: { und: 'Blog' } } },
    })
  })

  it('refuse a collection that has no hits', () => {
    expect(() => searched(undefined, { search: { labels: { team: 'Team' } } })).toThrow(
      /search\.labels names "team", which has no pages.*\(fix: /,
    )
  })

  it('refuse entries for a search that is off, and a search of entries whose pages are found already', () => {
    expect(() => presetModuleConfig(options(defineCollectionData(types, { team })))).toThrow(
      /shared\/data\.ts offers "team" to the site search, which is off.*\(fix: set search: true/,
    )
    expect(() =>
      searched(defineCollectionData(types, { blog: { fields: ['title'], search: { title: 'title' } } })),
    ).toThrow(/"blog".*pages are in the site search already.*\(fix: /)
  })

  it('leave a published collection out of the search unless it is offered to it', () => {
    expect(searched(defineCollectionData(types, { team: { fields: ['name'] } }))).not.toHaveProperty('collections.team')
  })
})

describe('the public object of a media file', () => {
  const model = { locales: ['de', 'en'], defaultLocale: 'de', types }
  const published = (chosen: readonly Feature[]) =>
    publishedDataFields(
      { types: {}, data: { collections: { team: { liveWhen: {}, fields: ['photo'] } } } },
      {
        locales: ['de', 'en'],
        defaultLocale: 'de',
        types: { team: { kind: 'multi', fields: { photo: { type: 'ref', to: 'media' } } } },
      },
      { images: chosen.includes('images') },
    ).media ?? []

  it.each([
    [features, 23],
    [['references', 'delivery'] as Feature[], 14],
  ])('is the same in a data file and through the API with %j', (chosen, count) => {
    const granted = anonymousFieldGrants(model, chosen, PUBLIC).media ?? []
    expect([...granted].sort()).toEqual([...published(chosen)].sort())
    expect(granted).toHaveLength(count)
  })

  it('names of the origin only who made the file and what part an AI had in each text', () => {
    const granted = anonymousFieldGrants(model, features, PUBLIC).media ?? []
    expect(granted.filter((path) => /^(?:provenance|textOrigin)/.test(path))).toEqual([
      'provenance.origin',
      'textOrigin.alt.kind',
      'textOrigin.title.kind',
      'textOrigin.description.kind',
    ])
  })
})

describe('definePreset()', () => {
  it('throws the first problem of the data files with its message', () => {
    const data = defineCollectionData(types, { team: { fields: ['name'] } })
    const modules = presetModuleConfig(options(data, roles(PUBLIC)))
    expect(() => definePreset({ modules, features, collections: types, collectionsUi, fieldTypes, data })).toThrow(
      /publishes name of "team"/,
    )
  })
})
