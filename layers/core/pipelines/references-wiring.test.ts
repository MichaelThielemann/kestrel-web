import { describe, expect, it } from 'vitest'
import type { PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { collectionVerbs, definePreset } from './index'
import type { CollectionModel, Feature } from './index'

const collections: Record<string, CollectionModel> = {
  settings: { kind: 'single', fields: { title: { type: 'text' }, navigation: { type: 'json' } } },
  redirects: { kind: 'single', fields: { rules: { type: 'json' } } },
  pages: {
    kind: 'multi',
    fields: {
      slug: { type: 'slug', localized: true },
      title: { localized: true },
      body: { type: 'json', localized: true },
      status: { localized: true },
    },
  },
  authors: { kind: 'multi', fields: { name: { type: 'text', localized: true }, links: { type: 'json' } } },
  footer: { kind: 'single', fields: { links: { type: 'json' } } },
}

const modules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
  },
  { use: '@michaelthielemann/kestrel-media-default' },
  {
    use: '@michaelthielemann/kestrel-references-default',
    config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
  },
  { use: '@michaelthielemann/kestrel-redirects-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]
const features: Feature[] = ['references', 'redirects']

function stepsOf(
  preset: { pipelines: { name: string; steps: readonly PipelineEntry[] }[] },
  name: string,
): readonly PipelineEntry[] | undefined {
  return preset.pipelines.find((pipeline) => pipeline.name === name)?.steps
}

function flat(steps: readonly PipelineEntry[] | undefined): string[] {
  return (steps ?? []).flatMap((entry) => (typeof entry === 'string' ? [entry] : [...entry.atomic]))
}

describe('references wiring of a collection that is not mounted', () => {
  const preset = definePreset({ modules, features, collections })

  it('checks and indexes its writes, guards and unindexes its deletes', () => {
    expect(flat(stepsOf(preset, 'createAuthors'))).toEqual(
      expect.arrayContaining(['references.check:authors', 'references.index:authors']),
    )
    expect(flat(stepsOf(preset, 'updateAuthors'))).toEqual(
      expect.arrayContaining(['references.check:authors', 'references.index:authors']),
    )
    const remove = flat(stepsOf(preset, 'deleteAuthors'))
    expect(remove.indexOf('references.guard:authors')).toBeLessThan(remove.indexOf('content.remove:authors'))
    expect(remove.indexOf('references.unindex:authors')).toBeGreaterThan(remove.indexOf('content.remove:authors'))
    expect(flat(stepsOf(preset, 'deleteAuthorsTranslation'))).toContain('references.index:authors')
  })

  it("answers who references one of its documents, for the admin's delete dialog", () => {
    expect(stepsOf(preset, 'authorsReferrers')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:authors.manage',
      'references.referrers:authors?deletedBy=deleteAuthors',
      'content.translationRefusals:authors?deletedBy=deleteAuthorsTranslation',
    ])
    expect(preset.triggers).toContainEqual({
      http: 'GET /admin/references/to/authors/:id',
      pipeline: 'authorsReferrers',
    })
    expect(collectionVerbs('authors', collections.authors ?? { kind: 'multi', fields: {} })).toMatchObject({
      referrers: 'authorsReferrers',
      referrersMany: 'authorsReferrersMany',
    })
  })
})

describe('references wiring of single collections', () => {
  const preset = definePreset({ modules, features, collections })

  it("checks the references of settings and of a generic single before each write, in the write's group", () => {
    expect(stepsOf(preset, 'setSettings')).toContainEqual({
      atomic: [
        'references.check:settings',
        'content.complete:settings',
        'content.set:settings?expectedUpdatedAt=required',
        'references.index:settings',
      ],
    })
    expect(stepsOf(preset, 'setFooter')).toContainEqual({
      atomic: [
        'references.check:footer',
        'content.complete:footer',
        'content.set:footer?expectedUpdatedAt=required',
        'references.index:footer',
      ],
    })
  })

  it('re-indexes settings, redirects and a generic single after the write, inside its group', () => {
    const queued = definePreset({
      modules: [
        ...modules.filter((entry) => !entry.use.endsWith('events-direct')),
        { use: '@michaelthielemann/kestrel-events-queue' },
      ],
      features: [...features, 'eventsQueue'],
      collections,
    })
    for (const current of [preset, queued]) {
      for (const [pipeline, name] of [
        ['setSettings', 'settings'],
        ['setRedirects', 'redirects'],
        ['setFooter', 'footer'],
      ] as const) {
        const steps = stepsOf(current, pipeline) ?? []
        const [group = []] = steps.filter((entry) => typeof entry !== 'string').map(({ atomic }) => [...atomic])
        expect(group.indexOf(`references.index:${name}`), pipeline).toBeGreaterThan(
          group.indexOf(`content.set:${name}?expectedUpdatedAt=required`),
        )
        expect(
          flat(steps).filter((step) => step === `references.index:${name}`),
          pipeline,
        ).toHaveLength(1)
      }
    }
    expect(stepsOf(queued, 'setSettings')).toContainEqual({
      atomic: [
        'references.check:settings',
        'content.complete:settings',
        'content.set:settings?expectedUpdatedAt=required',
        'references.index:settings',
        'events.emit:settings.updated',
      ],
    })
  })
})
