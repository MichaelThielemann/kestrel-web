import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import type { PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { definePipeline, definePreset, featureOrder, lanesFor, presetSchemas } from './index'
import type { CollectionModel, Feature, PresetStep } from './index'
import { presetModuleConfig } from './config'
import { checkPreset, reservedCollectionNames } from './checkPreset'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { clearHostWarnings, collectedHostWarnings } from '../config/host-warnings'

const baseModules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const VARIANT_LANES = { variants: ['generateImageVariants'] }

function withQueueInsteadOfDirect(
  modules: readonly { use: string; config?: unknown }[],
  lanes: Record<string, string[]> = {},
): { use: string; config?: unknown }[] {
  return [
    ...modules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-events-direct'),
    { use: '@michaelthielemann/kestrel-events-queue', config: { lanes } },
  ]
}

beforeEach(() => clearHostWarnings())

describe('definePreset eventsDeliveryStatus', () => {
  it('eventsDeliveryStatus requires a login and system.manage, in both delivery modes', () => {
    const direct = definePreset({ modules: baseModules, features: [] })
    expect(direct.pipelines.find((pipeline) => pipeline.name === 'eventsDeliveryStatus')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
      'events.readDeliveryStatus',
    ])

    const queued = [
      ...withQueueInsteadOfDirect(baseModules, VARIANT_LANES),
      { use: '@michaelthielemann/kestrel-images-default' },
    ]
    const queuedPreset = definePreset({ modules: queued, features: ['eventsQueue', 'images'] })
    expect(queuedPreset.pipelines.find((pipeline) => pipeline.name === 'eventsDeliveryStatus')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
      'events.readDeliveryStatus',
    ])
  })

  it('routes GET /admin/events/delivery to it, without needing the eventsQueue feature', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(preset.triggers).toContainEqual({ http: 'GET /admin/events/delivery', pipeline: 'eventsDeliveryStatus' })
  })
})

describe('definePreset probeDetails', () => {
  it('requires a login, a role and system.manage, and no trigger reaches it', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'probeDetails')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
    ])
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'probeDetails')).toBe(false)
  })
})

describe('definePreset image-variant queue guards', () => {
  const directModules = [...baseModules, { use: '@michaelthielemann/kestrel-images-default' }]
  function queueModules(lanes?: Record<string, string[]>): { use: string; config?: unknown }[] {
    return [...withQueueInsteadOfDirect(baseModules), { use: '@michaelthielemann/kestrel-images-default' }].map(
      (entry) =>
        entry.use === '@michaelthielemann/kestrel-events-queue'
          ? { ...entry, config: lanes === undefined ? {} : { lanes } }
          : entry,
    )
  }

  it('rejects a queue override for planImageVariants that does not run images.plan and emit images.planned first', () => {
    expect(() =>
      definePreset({
        modules: queueModules({ variants: ['generateImageVariants'] }),
        features: ['eventsQueue', 'images'],
        overrides: {
          planImageVariants: ['images.plan', 'images.generate', 'events.emit:images.planned', 'events.relay'],
        },
      }),
    ).toThrow(
      'preset: override for "planImageVariants" must run "images.plan" and emit "images.planned" – items would stay unavailable until the repair pass',
    )
  })

  it('rejects a queue override for generateImageVariants that places inline', () => {
    expect(() =>
      definePreset({
        modules: queueModules({ variants: ['generateImageVariants'] }),
        features: ['eventsQueue', 'images'],
        overrides: { generateImageVariants: ['images.plan', 'images.generate'] },
      }),
    ).toThrow('preset: override for "generateImageVariants" must not place – placing runs in the main lane')
  })

  it('rejects a queue module whose lanes config exists but omits generateImageVariants', () => {
    expect(() =>
      definePreset({ modules: queueModules({ other: ['some.step'] }), features: ['eventsQueue', 'images'] }),
    ).toThrow(
      'preset: module "@michaelthielemann/kestrel-events-queue" must run "generateImageVariants" in a lane of its own – a render must never block placing new items',
    )
  })

  it('rejects a queue module without lanes, which would render variants in the main lane', () => {
    expect(() => definePreset({ modules: queueModules(), features: ['eventsQueue', 'images'] })).toThrow(
      'preset: module "@michaelthielemann/kestrel-events-queue" must run "generateImageVariants" in a lane of its own – a render must never block placing new items',
    )
  })

  it('accepts the default queue composition, generateImageVariants placed in its own lane', () => {
    expect(() =>
      definePreset({
        modules: queueModules({ variants: ['generateImageVariants'] }),
        features: ['eventsQueue', 'images'],
      }),
    ).not.toThrow()
  })

  it('rejects a direct-mode override for generateImageVariants that runs images.plan inline', () => {
    expect(() =>
      definePreset({
        modules: directModules,
        features: ['images'],
        overrides: { generateImageVariants: ['images.plan', 'images.generate'] },
      }),
    ).toThrow(
      'preset: override for "generateImageVariants" runs "images.plan" inline – placeholders are never written in the upload request',
    )
  })

  it('accepts the default direct composition', () => {
    expect(() => definePreset({ modules: directModules, features: ['images'] })).not.toThrow()
  })
})

describe('definePreset media framing', () => {
  const directModules = [...baseModules, { use: '@michaelthielemann/kestrel-images-default' }]
  const queuedModules = [
    ...withQueueInsteadOfDirect(baseModules, VARIANT_LANES),
    { use: '@michaelthielemann/kestrel-images-default' },
  ]
  const framingSteps = [
    'authn.requireUser',
    'authz.requireRole',
    'authz.require:media.write',
    'authz.keepFields:media',
    'images.expectFraming',
    'images.setFraming',
    'images.generate',
    'media.get',
    'images.attach',
    'authz.fields:media?shape=item',
  ]

  it('stores the framing, renders the re-cut variants in the request and answers the item with its variants cut like getMedia, in direct delivery', () => {
    const preset = definePreset({ modules: directModules, features: ['images'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'setMediaFraming')?.steps).toEqual(framingSteps)
    expect(preset.triggers).toContainEqual({ http: 'PUT /media/:id/framing', pipeline: 'setMediaFraming' })
  })

  it('composes the same pipeline with the queue and leaves images.planned to planImageVariants alone', () => {
    const preset = definePreset({ modules: queuedModules, features: ['eventsQueue', 'images'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'setMediaFraming')?.steps).toEqual(framingSteps)
    const emitters = preset.pipelines
      .filter((pipeline) => pipelineSteps(pipeline.steps).includes('events.emit:images.planned'))
      .map((pipeline) => pipeline.name)
    expect(emitters).toEqual(['planImageVariants'])
  })

  it('has no framing pipeline or route without the images feature', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(preset.pipelines.some((pipeline) => pipeline.name === 'setMediaFraming')).toBe(false)
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'setMediaFraming')).toBe(false)
  })

  it('rejects an override for setMediaFraming that does not render after storing the framing', () => {
    expect(() =>
      definePreset({
        modules: directModules,
        features: ['images'],
        overrides: {
          setMediaFraming: [
            'authn.requireUser',
            'authz.require:media.write',
            'images.setFraming',
            'media.get',
            'images.attach',
          ],
        },
      }),
    ).toThrow(
      'preset: override for "setMediaFraming" must run "images.generate" after "images.setFraming" – the re-cut variants would wait for the repair pass',
    )
  })

  it('rejects an override for setMediaFraming that emits images.planned, which only planImageVariants raises', () => {
    expect(() =>
      definePreset({
        modules: queuedModules,
        features: ['eventsQueue', 'images'],
        overrides: {
          setMediaFraming: [
            'authn.requireUser',
            'authz.require:media.write',
            'images.setFraming',
            'images.generate',
            'events.emit:images.planned',
            'events.relay',
          ],
        },
      }),
    ).toThrow('preset: override for "setMediaFraming" emits "images.planned" – only "planImageVariants" raises it')
  })
})

describe('definePreset relay pipeline selection', () => {
  const relayCollections: Record<string, CollectionModel> = {
    pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: {}, body: {}, status: {} } },
  }

  function relayModules(features: readonly Feature[]): { use: string; config?: unknown }[] {
    return presetModuleConfig({
      dataDir: '/tmp/relay-selection',
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: '/tmp/relay-selection/blobs' },
      },
      model: { types: relayCollections },
      features,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'x' },
      media: { deniedTypes: ['text/html', 'application/xhtml+xml', 'image/svg+xml'] },
    })
  }

  function relayPipelinesOf(modules: readonly { use: string; config?: unknown }[]): unknown {
    const entry = modules.find((candidate) => candidate.use === '@michaelthielemann/kestrel-events-queue')
    const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
    return typeof config === 'object' && config !== null && 'relayPipelines' in config
      ? Reflect.get(config, 'relayPipelines')
      : undefined
  }

  it('boots with relayPipelines naming publishPage and unpublishPage when delivery is composed', () => {
    const features: Feature[] = ['eventsQueue', 'delivery']
    const modules = relayModules(features)
    expect(relayPipelinesOf(modules)).toEqual(['publishPage', 'unpublishPage'])
    const preset = definePreset({ modules, features, collections: relayCollections })
    expect(preset.pipelines.map((pipeline) => pipeline.name)).toEqual(
      expect.arrayContaining(['publishPage', 'unpublishPage']),
    )
  })

  it('boots with an empty relay selection when delivery is off, on another event trigger', () => {
    const features: Feature[] = ['eventsQueue', 'audit']
    const modules = relayModules(features)
    expect(relayPipelinesOf(modules)).toEqual([])
    expect(() => definePreset({ modules, features, collections: relayCollections })).not.toThrow()
  })

  it("rejects an exclude that drops a pipeline the queue's relay still names", () => {
    const features: Feature[] = ['eventsQueue', 'delivery']
    const modules = relayModules(features)
    expect(() => definePreset({ modules, features, collections: relayCollections, exclude: ['publishPage'] })).toThrow(
      /relay pipeline "publishPage"/,
    )
  })

  it("rejects overriding and excluding the same relayed pipeline at once, the preset's existing conflict check", () => {
    const features: Feature[] = ['eventsQueue', 'delivery']
    const modules = relayModules(features)
    expect(() =>
      definePreset({
        modules,
        features,
        collections: relayCollections,
        overrides: { publishPage: ['delivery.publish:pages'] },
        exclude: ['publishPage'],
      }),
    ).toThrow('preset: pipeline "publishPage" is both overridden and excluded')
  })

  it("accepts a relay selection naming a pipeline the preset itself never defines, leaving it to the module's own boot check", () => {
    const features: Feature[] = ['eventsQueue', 'delivery']
    const modules = relayModules(features).map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? {
            ...entry,
            config: {
              lanes: lanesFor(features),
              relayPipelines: ['publishPage', 'unpublishPage', 'notifyOwnPipeline'],
            },
          }
        : entry,
    )
    expect(() => definePreset({ modules, features, collections: relayCollections })).not.toThrow()
  })

  it("accepts a relay selection naming an inherited object property, leaving it to the module's own boot check", () => {
    const features: Feature[] = ['eventsQueue', 'delivery']
    const modules = relayModules(features).map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? { ...entry, config: { lanes: lanesFor(features), relayPipelines: ['toString', 'hasOwnProperty'] } }
        : entry,
    )
    expect(() => definePreset({ modules, features, collections: relayCollections })).not.toThrow()
  })

  it('still rejects a relay selection naming a known preset pipeline that this configuration never composes', () => {
    const features: Feature[] = ['eventsQueue', 'audit']
    const modules = relayModules(features).map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? { ...entry, config: { lanes: lanesFor(features), relayPipelines: ['publishPage'] } }
        : entry,
    )
    expect(() => definePreset({ modules, features, collections: relayCollections })).toThrow(
      /relay pipeline "publishPage"/,
    )
  })

  it('rejects a relay selection naming a collection pipeline dropped by exclude', () => {
    const features: Feature[] = ['eventsQueue', 'revisions']
    const modules = [...relayModules(features), { use: '@michaelthielemann/kestrel-revisions-default' }].map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? { ...entry, config: { lanes: lanesFor(features), relayPipelines: ['restorePageRevision'] } }
        : entry,
    )
    expect(() =>
      definePreset({ modules, features, collections: relayCollections, exclude: ['restorePageRevision'] }),
    ).toThrow(/relay pipeline "restorePageRevision"/)
  })

  const collectionsWithNews = {
    pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: {}, body: {}, status: {} } },
    news: { kind: 'multi', fields: { title: {}, body: {} } },
  } satisfies Record<string, CollectionModel>

  it("rejects a relay selection naming a generic collection's revision pipeline when the revisions feature is off", () => {
    const features: Feature[] = ['eventsQueue', 'delivery']
    const modules = relayModules(features).map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? { ...entry, config: { lanes: lanesFor(features), relayPipelines: ['restoreNewsRevision'] } }
        : entry,
    )
    expect(() => definePreset({ modules, features, collections: collectionsWithNews })).toThrow(
      /relay pipeline "restoreNewsRevision"/,
    )
  })

  it("rejects a relay selection naming a generic collection's revision pipeline dropped by exclude", () => {
    const features: Feature[] = ['eventsQueue', 'revisions']
    const modules = [...relayModules(features), { use: '@michaelthielemann/kestrel-revisions-default' }].map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? { ...entry, config: { lanes: lanesFor(features), relayPipelines: ['newsRevisions'] } }
        : entry,
    )
    expect(() =>
      definePreset({ modules, features, collections: collectionsWithNews, exclude: ['newsRevisions'] }),
    ).toThrow(/relay pipeline "newsRevisions"/)
  })
})

describe('definePreset relay pipeline selection over feature combinations', () => {
  const relayCollections: Record<string, CollectionModel> = {
    pages: {
      kind: 'multi',
      fields: {
        slug: { type: 'slug' },
        title: {},
        body: {},
        status: { type: 'enum', options: ['draft', 'published'] },
      },
    },
  }
  const triggerFeatures: readonly Feature[] = ['delivery', 'images', 'audit', 'revisions']
  const extraModules: Partial<Record<Feature, { use: string }>> = {
    images: { use: '@michaelthielemann/kestrel-images-default' },
    audit: { use: '@michaelthielemann/kestrel-audit-persistence' },
    revisions: { use: '@michaelthielemann/kestrel-revisions-default' },
  }

  function subsets<T>(items: readonly T[]): T[][] {
    return items.reduce<T[][]>((acc, item) => [...acc, ...acc.map((set) => [...set, item])], [[]])
  }

  function relayPipelinesOf(modules: readonly { use: string; config?: unknown }[]): string[] | undefined {
    const entry = modules.find((candidate) => candidate.use === '@michaelthielemann/kestrel-events-queue')
    const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
    if (typeof config !== 'object' || config === null || !('relayPipelines' in config)) return undefined
    const value = Reflect.get(config, 'relayPipelines')
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : undefined
  }

  it.each(subsets(triggerFeatures).map((subset) => [subset] as const))(
    'with eventsQueue and %j composes a relay selection that is a subset of publishPage/unpublishPage, without the preset throwing',
    (extra) => {
      const features: Feature[] = ['eventsQueue', ...extra]
      const modules = [
        ...presetModuleConfig({
          dataDir: '/tmp/relay-matrix',
          blobstore: {
            use: '@michaelthielemann/kestrel-blobstore-filesystem',
            config: { root: '/tmp/relay-matrix/blobs' },
          },
          model: { types: relayCollections },
          features,
          roles: { roles: { admin: ['*'] }, anonymous: [] },
          bootstrap: { username: 'admin', passwordHash: 'x' },
          media: { deniedTypes: ['text/html', 'application/xhtml+xml', 'image/svg+xml'] },
        }),
        ...extra
          .map((feature) => extraModules[feature])
          .filter((entry): entry is { use: string } => entry !== undefined),
      ]
      const relayPipelines = relayPipelinesOf(modules)
      expect(relayPipelines).toEqual(extra.includes('delivery') ? ['publishPage', 'unpublishPage'] : [])
      const preset = definePreset({ modules, features, collections: relayCollections })
      for (const name of relayPipelines ?? []) {
        expect(preset.pipelines.map((pipeline) => pipeline.name)).toContain(name)
      }
    },
  )

  it('with every feature on, still selects only publishPage and unpublishPage for the relay', () => {
    const features = featureOrder
    const modules = [
      ...presetModuleConfig({
        dataDir: '/tmp/relay-matrix-all',
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: '/tmp/relay-matrix-all/blobs' },
        },
        model: { types: relayCollections },
        features,
        replication: { siteId: 'test-site' },
        audit: { retentionDays: 365 },
        migrations: { migrations: [] },
        mfa: { secretKey: '5a'.repeat(32) },
        roles: { roles: { admin: ['*'] }, anonymous: [] },
        bootstrap: { username: 'admin', passwordHash: 'x' },
      }),
      { use: '@michaelthielemann/kestrel-images-default', config: {} },
      { use: '@michaelthielemann/kestrel-audit-persistence', config: {} },
      { use: '@michaelthielemann/kestrel-revisions-default', config: {} },
      { use: '@michaelthielemann/kestrel-ratelimit-memory', config: {} },
      { use: '@michaelthielemann/kestrel-references-default', config: {} },
      { use: '@michaelthielemann/kestrel-links-default', config: {} },
      { use: '@michaelthielemann/kestrel-redirects-default', config: {} },
      { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
      { use: '@michaelthielemann/kestrel-sanitize-svg', config: {} },
      { use: '@michaelthielemann/kestrel-migrations-default', config: {} },
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
      },
    ]
    const queueEntry = modules.find((entry) => entry.use === '@michaelthielemann/kestrel-events-queue')
    expect(queueEntry === undefined ? undefined : effectiveModuleConfig(queueEntry)).toMatchObject({
      relayPipelines: ['publishPage', 'unpublishPage'],
    })
    const preset = definePreset({ modules, features, collections: relayCollections })
    expect(preset.pipelines.map((pipeline) => pipeline.name)).toEqual(
      expect.arrayContaining(['publishPage', 'unpublishPage']),
    )
  })
})

describe('definePreset option handling', () => {
  it('defaults exportDir and homeSlug', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    const resolvePage = preset.pipelines.find((pipeline) => pipeline.name === 'resolvePage')
    expect(resolvePage?.steps).toContain('site.resolve:pages?home=home&status=published')
    const exportMedia = preset.pipelines.find((pipeline) => pipeline.name === 'exportMedia')
    expect(pipelineSteps(exportMedia?.steps ?? []).some((step) => step.startsWith('media.export:'))).toBe(true)
  })

  it('applies a custom exportDir and homeSlug', () => {
    const preset = definePreset({ modules: baseModules, features: [], exportDir: '/tmp/export', homeSlug: 'start' })
    const resolvePage = preset.pipelines.find((pipeline) => pipeline.name === 'resolvePage')
    expect(resolvePage?.steps).toContain('site.resolve:pages?home=start&status=published')
    const exportMedia = preset.pipelines.find((pipeline) => pipeline.name === 'exportMedia')
    expect(exportMedia?.steps).toContain('media.export:/tmp/export')
  })

  it("takes homeSlug from site-default's pages route when the option is left out", () => {
    const modules = [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-site-default', config: { routes: { pages: { home: 'start' } } } },
    ]
    const resolvePage = definePreset({ modules, features: [] }).pipelines.find(
      (pipeline) => pipeline.name === 'resolvePage',
    )
    expect(resolvePage?.steps).toContain('site.resolve:pages?home=start&status=published')
    expect(() => definePreset({ modules, features: [], homeSlug: 'start' })).not.toThrow()
    expect(() => definePreset({ modules, features: [], homeSlug: 'home' })).toThrow(
      'preset: homeSlug "home" differs from site-default\'s home "start"',
    )
  })

  it('sorts output pipelines by name', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    const names = preset.pipelines.map((pipeline) => pipeline.name)
    expect(names).toEqual([...names].sort())
  })

  it('keeps triggers in canonical order regardless of feature declaration order', () => {
    const modules = [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-links-default' },
      { use: '@michaelthielemann/kestrel-ratelimit-memory' },
    ]
    const a = definePreset({ modules, features: ['links', 'ratelimit'] })
    const b = definePreset({ modules, features: ['ratelimit', 'links'] })
    expect(a.triggers).toEqual(b.triggers)
    const pipelineNames = a.triggers.map((trigger) => trigger.pipeline)
    expect(pipelineNames.indexOf('checkLinks')).toBeLessThan(pipelineNames.indexOf('sweepRateLimits'))
  })

  it('applies overrides to the fully composed step list', () => {
    const preset = definePreset({
      modules: baseModules,
      features: [],
      overrides: {
        deletePage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.delete',
          { atomic: ['content.remove:pages'] },
          'events.emit:page.deleted',
          'events.relay',
        ],
      },
    })
    const deletePage = preset.pipelines.find((pipeline) => pipeline.name === 'deletePage')
    expect(deletePage?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.delete',
      { atomic: ['content.remove:pages'] },
      'events.emit:page.deleted',
      'events.relay',
    ])
  })

  it("rejects an override that drops the atomic group around a preset write pipeline's content step", () => {
    expect(() =>
      definePreset({
        modules: baseModules,
        features: [],
        overrides: {
          deletePage: [
            'authn.requireUser',
            'authz.requireRole',
            'authz.require:pages.delete',
            'content.remove:pages',
            'events.emit:page.deleted',
          ],
        },
      }),
    ).toThrow(/"deletePage".*"content\.remove:pages"/s)
  })

  it('accepts an override that reorders the atomic group without dropping it', () => {
    const preset = definePreset({
      modules: baseModules,
      features: [],
      overrides: {
        deletePage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.delete',
          { atomic: ['content.remove:pages'] },
          'events.emit:page.deleted',
          'events.relay',
        ],
      },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'deletePage')?.steps).toContainEqual({
      atomic: ['content.remove:pages'],
    })
  })

  it('accepts an override that switches the grouped write to content.set for the same collection', () => {
    const preset = definePreset({
      modules: baseModules,
      features: [],
      overrides: {
        createPage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.write',
          'validate.check:pages.body',
          'validate.sanitize:pages.body',
          {
            atomic: [
              'content.complete:pages?status=published&initial=draft&origin=new',
              'content.set:pages?expectedUpdatedAt=required',
            ],
          },
          'events.emit:page.created',
          'events.relay',
        ],
      },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'createPage')?.steps).toContainEqual({
      atomic: [
        'content.complete:pages?status=published&initial=draft&origin=new',
        'content.set:pages?expectedUpdatedAt=required',
      ],
    })
  })

  it('rejects an override that keeps the emit but drops events.relay', () => {
    expect(() =>
      definePreset({
        modules: baseModules,
        features: [],
        overrides: {
          deletePage: [
            'authn.requireUser',
            'authz.requireRole',
            'authz.require:pages.delete',
            { atomic: ['content.remove:pages'] },
            'events.emit:page.deleted',
          ],
        },
      }),
    ).toThrow(/"deletePage".*"events\.relay"/s)
  })

  it('accepts an override that keeps events.relay after the emit', () => {
    const preset = definePreset({
      modules: baseModules,
      features: [],
      overrides: {
        deletePage: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:pages.delete',
          { atomic: ['content.remove:pages'] },
          'events.emit:page.deleted',
          'events.relay',
        ],
      },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'deletePage')?.steps).toContainEqual('events.relay')
  })

  it('rejects an override that drops the deleteUser group without the events queue', () => {
    expect(() =>
      definePreset({
        modules: baseModules,
        features: [],
        overrides: {
          deleteUser: [
            'authn.requireUser',
            'authz.requireRole',
            'authz.require:users.manage',
            'authn.deleteUser',
            'events.emit:user.deleted?with=result',
          ],
        },
      }),
    ).toThrow(/"deleteUser".*"authn\.deleteUser"/s)
  })

  it('rejects an override that drops the deleteUser group with the events queue', () => {
    const modules = [...withQueueInsteadOfDirect(baseModules), { use: '@michaelthielemann/kestrel-revisions-default' }]
    expect(() =>
      definePreset({
        modules,
        features: ['eventsQueue', 'revisions'],
        overrides: {
          deleteUser: [
            'authn.requireUser',
            'authz.requireRole',
            'authz.require:users.manage',
            'authn.deleteUser',
            'events.emit:user.deleted?with=result',
          ],
        },
      }),
    ).toThrow(/"deleteUser".*"authn\.deleteUser"/s)
  })

  it('accepts an override that keeps the deleteUser group intact', () => {
    const modules = [...withQueueInsteadOfDirect(baseModules), { use: '@michaelthielemann/kestrel-revisions-default' }]
    const preset = definePreset({
      modules,
      features: ['eventsQueue', 'revisions'],
      overrides: {
        deleteUser: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:users.manage',
          'authn.requireRecentAuth:300',
          { atomic: ['authn.deleteUser', 'events.emit:user.deleted?with=result'] },
          'events.relay',
        ],
      },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'deleteUser')?.steps).toContainEqual({
      atomic: ['authn.deleteUser', 'events.emit:user.deleted?with=result'],
    })
  })

  it('throws for an override of an unknown pipeline name', () => {
    const overrides = { unknownPipeline: ['x'] }
    expect(() => definePreset({ modules: baseModules, features: [], overrides })).toThrow()
  })

  it('rejects an override naming a step no registered module provides', () => {
    const preset = definePreset({
      modules: baseModules,
      features: [],
      // @ts-expect-error "authn.requireUsr" is not a registered step
      overrides: { me: ['authn.requireUser', 'authn.requireUsr', 'authn.loadIdentity'] },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'me')?.steps).toEqual([
      'authn.requireUser',
      'authn.requireUsr',
      'authn.loadIdentity',
    ])
  })

  it("accepts an override widened with a step union of the consumer's own modules", () => {
    const preset = definePreset<Record<string, CollectionModel>, PresetStep | 'own.step'>({
      modules: baseModules,
      features: [],
      overrides: { me: ['authn.requireUser', 'authz.requireRole', 'own.step'] },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'me')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'own.step',
    ])
  })

  it('excludes a pipeline and its trigger', () => {
    const preset = definePreset({ modules: baseModules, features: [], exclude: ['me'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'me')).toBeUndefined()
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'me')).toBe(false)
  })

  it('throws when the same pipeline name is both overridden and excluded', () => {
    expect(() =>
      definePreset({
        modules: baseModules,
        features: [],
        overrides: { me: ['authn.requireUser', 'authz.requireRole', 'authn.loadIdentity'] },
        exclude: ['me'],
      }),
    ).toThrow()
  })

  it('schedules reconcileMedia nightly and report-only without any feature', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'reconcileMedia')?.steps).toEqual(['media.reconcile'])
    expect(preset.triggers.find((trigger) => trigger.pipeline === 'reconcileMedia')).toEqual({
      cron: '30 4 * * *',
      pipeline: 'reconcileMedia',
    })
  })

  it('offers the admin routes for the reconcile report and the orphan deletion', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'reconcileMediaReport')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:media.manage',
      'media.reconcile',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'reconcileMediaDelete')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:media.manage',
      'media.reconcileDelete',
    ])
    expect(preset.triggers.find((trigger) => trigger.pipeline === 'reconcileMediaReport')).toEqual({
      http: 'POST /admin/media/reconcile',
      pipeline: 'reconcileMediaReport',
    })
    expect(preset.triggers.find((trigger) => trigger.pipeline === 'reconcileMediaDelete')).toEqual({
      http: 'POST /admin/media/reconcile/delete',
      pipeline: 'reconcileMediaDelete',
    })
  })

  it('registers the code-declared image sizes through a pipeline without a trigger', () => {
    const preset = definePreset({
      modules: [...baseModules, { use: '@michaelthielemann/kestrel-images-default' }],
      features: ['images'],
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'registerImageSizesBoot')?.steps).toEqual([
      'images.register',
    ])
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'registerImageSizesBoot')).toBe(false)
  })

  it('exposes retrying the variants that gave up behind images.manage', () => {
    const preset = definePreset({
      modules: [...baseModules, { use: '@michaelthielemann/kestrel-images-default' }],
      features: ['images'],
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'retryFailedImages')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:images.manage',
      'images.retryFailed',
    ])
    expect(preset.triggers.find((trigger) => trigger.pipeline === 'retryFailedImages')).toEqual({
      http: 'POST /admin/images/retry-failed',
      pipeline: 'retryFailedImages',
    })
  })

  it('applies a custom cron schedule', () => {
    const preset = definePreset({ modules: baseModules, features: [], schedules: { cleanupSessions: '5 5 * * *' } })
    const trigger = preset.triggers.find((t) => t.pipeline === 'cleanupSessions')
    expect(trigger).toEqual({ cron: '5 5 * * *', pipeline: 'cleanupSessions' })
  })

  it('throws for a schedule on an unknown or non-cron pipeline', () => {
    const schedules = { me: '5 5 * * *' }
    expect(() =>
      definePreset({ modules: baseModules, features: [], schedules: boundaryCast(schedules, 'json') }),
    ).toThrow()
  })

  it('throws naming the gating feature for a schedule on a known cron pipeline whose feature is not enabled', () => {
    expect(() => definePreset({ modules: baseModules, features: [], schedules: { checkLinks: '5 5 * * *' } })).toThrow(
      'preset: schedule for pipeline "checkLinks" – feature "links" is not enabled',
    )
  })

  it('throws a specific error when the same pipeline is both excluded and rescheduled', () => {
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-ratelimit-memory' }]
    expect(() =>
      definePreset({
        modules,
        features: ['ratelimit'],
        exclude: ['sweepRateLimits'],
        schedules: { sweepRateLimits: '0 0 * * *' },
      }),
    ).toThrow('preset: pipeline "sweepRateLimits" is both excluded and rescheduled')
  })
})

describe('definePreset status filtering', () => {
  const news = {
    news: {
      kind: 'multi' as const,
      fields: { title: {}, status: { type: 'enum', options: ['draft', 'finished', 'published'] } },
    },
  }

  it('pins the derived live value on the public list and read pipelines', () => {
    const preset = definePreset({ modules: baseModules, features: [], collections: news })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listNews')?.steps).toContain(
      'content.list:news?status=published',
    )
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'readNews')?.steps).toContain(
      'content.get:news?status=published',
    )
  })

  it('pins the declared live value when the collection UI names a workflow', () => {
    const collections = {
      news: { kind: 'multi' as const, fields: { title: {}, state: { type: 'enum', options: ['entwurf', 'live'] } } },
    }
    const preset = definePreset({
      modules: baseModules,
      features: [],
      collections,
      collectionsUi: { news: { workflow: { field: 'state', live: 'live', draft: 'entwurf' } } },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listNews')?.steps).toContain(
      'content.list:news?state=live',
    )
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'readNews')?.steps).toContain(
      'content.get:news?state=live',
    )
  })

  it('pins a declared workflow that renames the values of the reserved status field', () => {
    const collections = {
      news: { kind: 'multi' as const, fields: { title: {}, status: { type: 'enum', options: ['entwurf', 'live'] } } },
    }
    const preset = definePreset({
      modules: baseModules,
      features: [],
      collections,
      collectionsUi: { news: { workflow: { field: 'status', live: 'live', draft: 'entwurf' } } },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listNews')?.steps).toContain(
      'content.list:news?status=live',
    )
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'readNews')?.steps).toContain(
      'content.get:news?status=live',
    )
  })

  it('encodes a live value that is not URL-safe', () => {
    const collections = {
      news: {
        kind: 'multi' as const,
        fields: { title: {}, status: { type: 'enum', options: ['entwurf', 'live & kicking'] } },
      },
    }
    const preset = definePreset({
      modules: baseModules,
      features: [],
      collections,
      collectionsUi: { news: { workflow: { field: 'status', live: 'live & kicking', draft: 'entwurf' } } },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listNews')?.steps).toContain(
      'content.list:news?status=live%20%26%20kicking',
    )
  })

  it('filters nothing when a status enum carries neither draft nor published', () => {
    const collections = {
      news: { kind: 'multi' as const, fields: { title: {}, status: { type: 'enum', options: ['entwurf', 'live'] } } },
    }
    const preset = definePreset({ modules: baseModules, features: [], collections })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listNews')?.steps).toContain('content.list:news')
  })

  it('filters nothing for a collection without a status field', () => {
    const collections = { news: { kind: 'multi' as const, fields: { title: {} } } }
    const preset = definePreset({ modules: baseModules, features: [], collections })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listNews')?.steps).toContain('content.list:news')
  })
})

describe('definePreset module coupling', () => {
  it('throws when a feature is enabled but its module is not configured', () => {
    expect(() => definePreset({ modules: baseModules, features: ['revisions'] })).toThrow(
      'preset: feature "revisions" requires module "@michaelthielemann/kestrel-revisions-default"',
    )
  })

  it('throws naming the first missing module when delivery is enabled but only one of its two modules is configured', () => {
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-delivery-static' }]
    expect(() => definePreset({ modules, features: ['delivery'] })).toThrow(
      'preset: feature "delivery" requires module "@michaelthielemann/kestrel-renderer-nuxt"',
    )
  })

  it('succeeds when delivery is enabled and both its modules are configured', () => {
    const modules = [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-delivery-static' },
      { use: '@michaelthielemann/kestrel-renderer-nuxt' },
    ]
    expect(() => definePreset({ modules, features: ['delivery'] })).not.toThrow()
  })

  it('throws when migrations is enabled but its module is not configured', () => {
    expect(() => definePreset({ modules: baseModules, features: ['migrations'] })).toThrow(
      'preset: feature "migrations" requires module "@michaelthielemann/kestrel-migrations-default"',
    )
  })

  it('wires listMigrations/applyMigrations and their triggers when migrations is enabled and configured', () => {
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-migrations-default' }]
    const preset = definePreset({ modules, features: ['migrations'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'listMigrations')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:migrations.manage',
      'migrations.list',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'applyMigrations')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:migrations.manage',
      'migrations.apply',
    ])
    expect(preset.triggers).toContainEqual({ http: 'GET /admin/migrations', pipeline: 'listMigrations' })
    expect(preset.triggers).toContainEqual({ http: 'POST /admin/migrations/apply', pipeline: 'applyMigrations' })
  })

  it('warns when a feature module is configured but its feature is not enabled', () => {
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-revisions-default' }]
    definePreset({ modules, features: [] })
    expect(collectedHostWarnings().map((warning) => warning.message)).toContain(
      'preset: module "@michaelthielemann/kestrel-revisions-default" is configured but feature "revisions" is not enabled, so its pipelines and steps are not wired',
    )
  })

  it('never warns for a module mapped to no feature', () => {
    definePreset({ modules: baseModules, features: [], unlimitedLogin: true })
    expect(collectedHostWarnings()).toEqual([])
  })

  it('throws when redirects is enabled but validate-jsonschema config lacks the redirects.rules schema key', () => {
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-redirects-default' }]
    expect(() => definePreset({ modules, features: ['redirects'] })).toThrow(
      'preset: feature "redirects" needs schema "redirects.rules" in validate-jsonschema config – use presetSchemas()',
    )
  })

  it('succeeds when redirects is enabled and validate-jsonschema config has the redirects.rules schema key', () => {
    const modules = [
      ...baseModules.filter((m) => m.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
      },
      { use: '@michaelthielemann/kestrel-redirects-default' },
    ]
    expect(() => definePreset({ modules, features: ['redirects'] })).not.toThrow()
  })

  it('throws naming the missing validate-jsonschema module when redirects is enabled and that module is absent entirely', () => {
    const modules = [
      ...baseModules.filter((m) => m.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      { use: '@michaelthielemann/kestrel-redirects-default' },
    ]
    expect(() => definePreset({ modules, features: ['redirects'] })).toThrow(
      'preset: feature "redirects" needs module "@michaelthielemann/kestrel-validate-jsonschema" with schema "redirects.rules" – use presetSchemas()',
    )
  })
})

describe('definePreset feature composition', () => {
  it('wires redirects without delivery: publishAllPages absent, setRedirects still exports, resolvePage still looks up', () => {
    const modules = [
      ...baseModules.filter((m) => m.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
      },
      { use: '@michaelthielemann/kestrel-redirects-default' },
    ]
    const preset = definePreset({ modules, features: ['redirects'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'publishAllPages')).toBeUndefined()
    const setRedirects = preset.pipelines.find((pipeline) => pipeline.name === 'setRedirects')
    expect(setRedirects?.steps).toContain('redirects.export')
    const resolvePage = preset.pipelines.find((pipeline) => pipeline.name === 'resolvePage')
    expect(resolvePage?.steps).toContain('redirects.lookup')
  })

  it('throws when a feature pipeline name collides with a base pipeline', async () => {
    vi.resetModules()
    vi.doMock('./features/audit', async (importOriginal) => ({
      ...(await importOriginal<typeof import('./features/audit')>()),
      default: () => ({
        modules: ['@michaelthielemann/kestrel-audit-persistence'],
        pipelines: { login: ['x'] },
        patches: [],
      }),
    }))
    const { definePreset: definePresetWithCollidingAudit } = await import('./index')
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-audit-persistence' }]
    expect(() => definePresetWithCollidingAudit({ modules, features: ['audit'] })).toThrow()
    vi.doUnmock('./features/audit')
    vi.resetModules()
  })
})

describe('definePreset step ordering', () => {
  it('keeps delivery.publish and delivery.unpublish out of every page write pipeline', () => {
    const modules = [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-references-default' },
      { use: '@michaelthielemann/kestrel-links-default' },
      { use: '@michaelthielemann/kestrel-delivery-static' },
      { use: '@michaelthielemann/kestrel-renderer-nuxt' },
    ]
    const preset = definePreset({ modules, features: ['references', 'links', 'delivery'] })
    const writePipelines = preset.pipelines.filter((pipeline) =>
      ['createPage', 'updatePage', 'deletePage', 'deletePageTranslation', 'restorePageRevision'].includes(
        pipeline.name,
      ),
    )
    expect(writePipelines.length).toBeGreaterThan(0)
    for (const pipeline of writePipelines) {
      const steps = pipelineSteps(pipeline.steps)
      expect(steps.some((step) => step.startsWith('delivery.'))).toBe(false)
    }
    const publishPage = preset.pipelines.find((pipeline) => pipeline.name === 'publishPage')
    const unpublishPage = preset.pipelines.find((pipeline) => pipeline.name === 'unpublishPage')
    expect(publishPage && pipelineSteps(publishPage.steps)).toEqual([
      'delivery.publish:pages',
      'delivery.requestIndexes',
    ])
    expect(unpublishPage && pipelineSteps(unpublishPage.steps)).toEqual([
      'delivery.unpublish:pages',
      'delivery.requestIndexes',
    ])
  })

  it('registers the delivery event triggers, gated by translatability for translationRemoved', () => {
    const modules = [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-references-default' },
      { use: '@michaelthielemann/kestrel-links-default' },
      { use: '@michaelthielemann/kestrel-delivery-static' },
      { use: '@michaelthielemann/kestrel-renderer-nuxt' },
    ]
    const preset = definePreset({ modules, features: ['references', 'links', 'delivery'] })
    const eventTriggers = preset.triggers.filter(
      (trigger): trigger is { event: string; pipeline: string } => 'event' in trigger,
    )
    expect(eventTriggers).toContainEqual({ event: 'page.created', pipeline: 'publishPage' })
    expect(eventTriggers).toContainEqual({ event: 'page.updated', pipeline: 'publishPage' })
    expect(eventTriggers).toContainEqual({ event: 'page.deleted', pipeline: 'unpublishPage' })
    expect(eventTriggers.some((trigger) => trigger.event === 'page.restored')).toBe(false)
    expect(eventTriggers.some((trigger) => trigger.event === 'page.translationRemoved')).toBe(false)
  })
})

describe('definePreset restored-revision publish triggers', () => {
  const pages: CollectionModel = {
    kind: 'multi',
    fields: {
      slug: { type: 'slug', localized: true },
      title: { localized: true },
      body: { localized: true },
      status: { localized: true },
    },
  }
  const blog: CollectionModel = {
    kind: 'multi',
    mount: true,
    fields: {
      slug: { type: 'slug', localized: true },
      title: { localized: true },
      body: { localized: true },
      status: { localized: true },
    },
  }
  const collections = { settings: { kind: 'single' as const, fields: { title: { type: 'text' } } }, pages, blog }
  const deliveryModules = [
    ...baseModules.map((entry) =>
      entry.use.endsWith('authz-roles') ? { ...entry, config: { anonymous: ['pages.read', 'blog.read'] } } : entry,
    ),
    { use: '@michaelthielemann/kestrel-references-default' },
    { use: '@michaelthielemann/kestrel-links-default' },
    { use: '@michaelthielemann/kestrel-delivery-static' },
    { use: '@michaelthielemann/kestrel-renderer-nuxt' },
  ]
  const revisionModules = [...deliveryModules, { use: '@michaelthielemann/kestrel-revisions-default' }]
  const withoutRevisions: Feature[] = ['references', 'links', 'delivery']
  const withRevisions: Feature[] = [...withoutRevisions, 'revisions']

  function publishTriggers(options: Parameters<typeof definePreset>[0]): string[] {
    return definePreset(options)
      .triggers.flatMap((trigger) =>
        'event' in trigger &&
        ['publishPage', 'unpublishPage', 'publishBlog', 'unpublishBlog'].includes(trigger.pipeline)
          ? [`${trigger.event} -> ${trigger.pipeline}`]
          : [],
      )
      .sort()
  }

  const unconditional = [
    'blog.created -> publishBlog',
    'blog.deleted -> unpublishBlog',
    'blog.translationRemoved -> publishBlog',
    'blog.updated -> publishBlog',
    'page.created -> publishPage',
    'page.deleted -> unpublishPage',
    'page.translationRemoved -> publishPage',
    'page.updated -> publishPage',
  ]

  it('composes no restored trigger on a publish pipeline without revisions', () => {
    expect(publishTriggers({ modules: deliveryModules, features: withoutRevisions, collections })).toEqual(
      unconditional,
    )
  })

  it('publishes a page and a mounted document again once revisions restore them', () => {
    expect(publishTriggers({ modules: revisionModules, features: withRevisions, collections })).toEqual(
      [...unconditional, 'blog.restored -> publishBlog', 'page.restored -> publishPage'].sort(),
    )
  })

  it('leaves out the restored trigger whose restore pipeline is excluded', () => {
    expect(
      publishTriggers({
        modules: revisionModules,
        features: withRevisions,
        collections,
        exclude: ['restorePageRevision'],
      }),
    ).toEqual([...unconditional, 'blog.restored -> publishBlog'].sort())
  })

  it('keeps the created, updated, deleted and translationRemoved triggers when the write pipeline that emits one is excluded', () => {
    expect(
      publishTriggers({ modules: deliveryModules, features: withoutRevisions, collections, exclude: ['updatePage'] }),
    ).toEqual(unconditional)
  })

  it('still reports an override of the restore pipeline that drops its emit', () => {
    const { problems } = checkPreset({
      modules: revisionModules,
      features: withRevisions,
      collections,
      overrides: {
        restorePageRevision: [
          'authn.requireUser',
          'authz.require:pages.write',
          'revisions.restore:pages',
          'revisions.reportRestore',
        ],
      },
    })
    expect(problems).toContainEqual(
      expect.objectContaining({ code: 'preset/override-drops-watched-emit', pipeline: 'restorePageRevision' }),
    )
  })
})

describe('presetSchemas', () => {
  it('returns pages.body and settings.navigation without the redirects feature', () => {
    const schemas = presetSchemas({ features: [] })
    expect(Object.keys(schemas).sort()).toEqual(['pages.body', 'settings.navigation'])
    expect(schemas['settings.navigation']).toMatch(/schemas\/settings\.navigation\.json$/)
  })

  it('adds redirects.rules with the redirects feature', () => {
    const schemas = presetSchemas({ features: ['redirects'] })
    expect(Object.keys(schemas).sort()).toEqual(['pages.body', 'redirects.rules', 'settings.navigation'])
    expect(schemas['redirects.rules']).toMatch(/redirects\.rules\.json$/)
  })

  it('does not register a body schema for a single-kind collection', () => {
    const schemas = presetSchemas({
      features: [],
      collections: { profile: { kind: 'single', fields: { bio: {}, body: {} } } },
    })
    expect(schemas['profile.body']).toBeUndefined()
  })

  it('registers a body schema for a multi-kind collection', () => {
    const schemas = presetSchemas({
      features: [],
      collections: { news: { kind: 'multi', fields: { title: {}, body: {} } } },
    })
    expect(schemas['news.body']).toMatch(/schemas[/\\]news\.body\.json$/)
  })

  it('registers no slug schema for pages, whose full path site-default checks against the reserved paths', () => {
    const schemas = presetSchemas({ features: [] })
    expect(schemas['pages.slug']).toBeUndefined()
  })

  it('registers a slug schema rejecting the reserved segments for a page-like collection outside the path index', () => {
    const schemas = presetSchemas({
      features: [],
      collections: { news: { kind: 'multi', fields: { slug: {}, status: {}, body: {} } } },
    })
    expect(schemas['news.slug']).toEqual({ type: ['string', 'null'], not: { enum: ['api', 'admin', 'media'] } })
  })

  it('registers no slug schema for a collection missing status or body', () => {
    const schemas = presetSchemas({
      features: [],
      collections: { news: { kind: 'multi', fields: { slug: {}, title: {}, body: {} } } },
    })
    expect(schemas['news.slug']).toBeUndefined()
  })

  it('respects KESTREL_BLOCK_SCHEMA and KESTREL_REDIRECTS_SCHEMA overrides', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/custom/pages.body.json')
    vi.stubEnv('KESTREL_REDIRECTS_SCHEMA', '/custom/redirects.rules.json')
    const schemas = presetSchemas({ features: ['redirects'] })
    expect(schemas['pages.body']).toBe('/custom/pages.body.json')
    expect(schemas['redirects.rules']).toBe('/custom/redirects.rules.json')
    vi.unstubAllEnvs()
  })

  describe('settings.navigation fallback', () => {
    let appRoot: string | undefined

    afterEach(() => {
      vi.unstubAllEnvs()
      if (appRoot) rmSync(appRoot, { recursive: true, force: true })
    })

    it('uses the layer default when the consumer has no schemas/settings.navigation.json', () => {
      appRoot = tempDir('kestrel-preset-')
      vi.stubEnv('KESTREL_APP_ROOT', appRoot)
      const schemas = presetSchemas({ features: [] })
      expect(schemas['settings.navigation']).toMatch(/layers[/\\]core[/\\]schemas[/\\]settings\.navigation\.json$/)
    })

    it('uses the consumer file when schemas/settings.navigation.json exists', () => {
      appRoot = tempDir('kestrel-preset-')
      mkdirSync(join(appRoot, 'schemas'), { recursive: true })
      const consumerPath = join(appRoot, 'schemas', 'settings.navigation.json')
      writeFileSync(consumerPath, '{}')
      vi.stubEnv('KESTREL_APP_ROOT', appRoot)
      const schemas = presetSchemas({ features: [] })
      expect(schemas['settings.navigation']).toBe(consumerPath)
    })
  })
})

describe('definePreset eventsQueue feature', () => {
  const modules = [
    ...withQueueInsteadOfDirect(baseModules, VARIANT_LANES),
    { use: '@michaelthielemann/kestrel-images-default' },
  ]

  it('wires the five pipelines and triggers when enabled with the queue module and an event trigger present', () => {
    const preset = definePreset({ modules, features: ['eventsQueue', 'images'] })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'eventsQueueStatus')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
      'events.readQueueStatus',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'eventsDead')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
      'events.listDead',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'eventsRetryDead')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
      'events.retryDead:all',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'eventsRetryOne')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:system.manage',
      'events.retryDead:one',
    ])
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'purgeEvents')?.steps).toEqual(['events.purgeDone'])

    expect(preset.triggers).toContainEqual({ http: 'GET /admin/events/status', pipeline: 'eventsQueueStatus' })
    expect(preset.triggers).toContainEqual({ http: 'GET /admin/events/dead', pipeline: 'eventsDead' })
    expect(preset.triggers).toContainEqual({ http: 'POST /admin/events/retry', pipeline: 'eventsRetryDead' })
    expect(preset.triggers).toContainEqual({ http: 'POST /admin/events/dead/:id/retry', pipeline: 'eventsRetryOne' })
    expect(preset.triggers).toContainEqual({ cron: '58 4 * * *', pipeline: 'purgeEvents' })
  })

  it('boots with no event trigger at all, an idle queue being a valid configuration', () => {
    expect(() =>
      definePreset({
        modules: [...withQueueInsteadOfDirect(baseModules), { use: '@michaelthielemann/kestrel-images-default' }],
        features: ['eventsQueue', 'images'],
        exclude: ['generateImageVariants'],
      }),
    ).not.toThrow()
  })
})

describe('definePreset event module invariants', () => {
  const noEvents = baseModules.filter((entry) => !entry.use.includes('kestrel-events-'))

  it('throws when no module provides the events@1 bus', () => {
    expect(() => definePreset({ modules: noEvents, features: [] })).toThrow(
      'preset: every instance needs module "@michaelthielemann/kestrel-events-inmemory" – it provides events@1 – use presetModuleConfig()',
    )
  })

  it('throws when the bus is configured but no delivery module is', () => {
    const modules = [...noEvents, { use: '@michaelthielemann/kestrel-events-inmemory' }]
    expect(() => definePreset({ modules, features: [] })).toThrow(
      'preset: configure exactly one event delivery module, "@michaelthielemann/kestrel-events-queue" or "@michaelthielemann/kestrel-events-direct" – found none',
    )
  })

  it('throws when both delivery modules are configured', () => {
    const modules = [
      ...noEvents,
      { use: '@michaelthielemann/kestrel-events-inmemory' },
      { use: '@michaelthielemann/kestrel-ratelimit-memory' },
      { use: '@michaelthielemann/kestrel-events-direct' },
      { use: '@michaelthielemann/kestrel-events-queue' },
    ]
    expect(() => definePreset({ modules, features: [] })).toThrow(
      'preset: configure exactly one event delivery module, "@michaelthielemann/kestrel-events-queue" or "@michaelthielemann/kestrel-events-direct" – found "@michaelthielemann/kestrel-events-queue" and "@michaelthielemann/kestrel-events-direct"',
    )
  })

  it('throws when the eventsQueue feature is enabled but the queue module is not configured', () => {
    expect(() => definePreset({ modules: baseModules, features: ['eventsQueue'] })).toThrow(
      'preset: feature "eventsQueue" requires module "@michaelthielemann/kestrel-events-queue"',
    )
  })

  it('throws when the queue module is configured but the eventsQueue feature is not enabled, without also warning', () => {
    const modules = withQueueInsteadOfDirect(baseModules)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(() => definePreset({ modules, features: [] })).toThrow(
      'preset: module "@michaelthielemann/kestrel-events-queue" is configured but feature "eventsQueue" is not enabled – use presetModuleConfig()',
    )
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })
})

describe('definePreset admin schema access guard', () => {
  it('rejects an adminSchemaModel override without authz.describePipelineAccess', () => {
    expect(() =>
      definePreset({
        modules: baseModules,
        features: [],
        overrides: { adminSchemaModel: ['authn.requireUser', 'authz.requireRole', 'content.describeModel'] },
      }),
    ).toThrow('preset: override for "adminSchemaModel" drops "authz.describePipelineAccess"')
  })

  it('accepts an adminSchemaModel override that keeps authz.describePipelineAccess, and requires a role in it', () => {
    const preset = definePreset({
      modules: baseModules,
      features: [],
      overrides: {
        adminSchemaModel: [
          'authn.requireUser',
          'authz.requireRole',
          'content.describeModel',
          'authz.describePipelineAccess',
        ],
      },
    })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'adminSchemaModel')?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'content.describeModel',
      'authz.describePipelineAccess',
    ])
  })
})

describe('definePreset collection name validation', () => {
  it.each(['my-collection', '1collection', 'MyCollection', 'newsItem'])(
    'throws for an invalid collection name %s',
    (name) => {
      expect(() =>
        definePreset({ modules: baseModules, features: [], collections: { [name]: { kind: 'single', fields: {} } } }),
      ).toThrow(`preset: collection name "${name}" must match`)
    },
  )

  it.each(['site', 'media', 'users', 'health', 'login', 'logout', 'me', 'admin'])(
    'throws for the reserved collection name %s',
    (name) => {
      expect(() =>
        definePreset({ modules: baseModules, features: [], collections: { [name]: { kind: 'single', fields: {} } } }),
      ).toThrow(`preset: collection name "${name}" is reserved`)
    },
  )

  it('keeps a collection named roles valid beside the user roles route', () => {
    expect(reservedCollectionNames().has('roles')).toBe(false)
    for (const kind of ['single', 'multi'] as const) {
      expect(() =>
        definePreset({ modules: baseModules, features: [], collections: { roles: { kind, fields: {} } } }),
      ).not.toThrow()
    }
  })

  it.each(['system', 'images', 'insights', 'migrations', 'references', 'replication', 'events', 'links', 'paths'])(
    "throws for the collection name %s, which the preset's own pipelines or admin pages use, and says why",
    (name) => {
      for (const kind of ['single', 'multi'] as const) {
        expect(() =>
          definePreset({ modules: baseModules, features: [], collections: { [name]: { kind, fields: {} } } }),
        ).toThrow(new RegExp(`preset: collection name "${name}" is reserved: .+`))
      }
    },
  )

  it("reserves every permission prefix the preset's own pipelines require, derived from the composed pipelines", () => {
    const first = checkPreset({ modules: baseModules, features: [...featureOrder] })
    const needed = new Set(
      first.problems.flatMap((problem) => /requires module "([^"]+)"/.exec(problem.message)?.[1] ?? []),
    )
    const { preset } = checkPreset({
      modules: [...baseModules, ...[...needed].map((use) => ({ use }))],
      features: [...featureOrder],
    })
    const prefixes = new Set<string>()
    for (const pipeline of preset.pipelines) {
      for (const step of pipelineSteps(pipeline.steps)) {
        const prefix = /^authz\.require:([a-z][a-z0-9_]*)\./.exec(step)?.[1]
        if (prefix !== undefined && !['pages', 'settings', 'redirects'].includes(prefix)) prefixes.add(prefix)
      }
    }
    expect(prefixes.size).toBeGreaterThan(5)
    const reserved = reservedCollectionNames()
    for (const prefix of prefixes) expect(reserved.has(prefix), prefix).toBe(true)
    expect(reserved.has('pages') || reserved.has('settings') || reserved.has('redirects')).toBe(false)
  })

  it.each(['system', 'images', 'insights', 'migrations'])(
    'gives the permission its own pipelines require as the reason %s is reserved',
    (name) => {
      expect(reservedCollectionNames().get(name)).toContain(`"${name}.*" permissions`)
    },
  )

  it('reserves the name of every page of its own the admin has', () => {
    const pages = readdirSync(join(import.meta.dirname, '../../admin/app/pages/admin'))
      .map((entry) => entry.replace(/\.vue$/, ''))
      .filter((entry) => /^[a-z][a-z0-9_]*$/.test(entry) && entry !== 'index')
    expect(pages.length).toBeGreaterThan(3)
    for (const page of pages) expect(reservedCollectionNames().has(page), page).toBe(true)
  })

  it('accepts the snake_case names the backend accepts', () => {
    expect(() =>
      definePreset({ modules: baseModules, features: [], collections: { news_item: { kind: 'multi', fields: {} } } }),
    ).not.toThrow()
  })
})

describe('definePreset collection pipeline collisions', () => {
  it('names the collection, not a feature, when a generated pipeline collides with an existing one', () => {
    expect(() =>
      definePreset({ modules: baseModules, features: [], collections: { user: { kind: 'multi', fields: {} } } }),
    ).toThrow('preset: collection "user" pipeline "createUser" collides with an existing pipeline')
  })
})

describe('definePreset revisions feature', () => {
  const modules = [...baseModules, { use: '@michaelthielemann/kestrel-revisions-default' }]
  const collections: Record<string, CollectionModel> = {
    pages: { kind: 'multi', fields: { slug: {}, title: {}, body: {}, status: {}, locale: { localized: true } } },
    news: { kind: 'multi', fields: { title: {}, body: {} } },
    profile: { kind: 'single', fields: { bio: {} } },
  }
  const preset = definePreset({ modules, features: ['revisions'], collections })
  const stepsOf = (name: string): readonly string[] =>
    pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [])

  it('records a revision directly after the content step of create and update', () => {
    expect(stepsOf('createPage')[stepsOf('createPage').indexOf('content.create:pages') + 1]).toBe(
      'revisions.record:pages',
    )
    expect(
      stepsOf('updatePage')[stepsOf('updatePage').indexOf('content.update:pages?expectedUpdatedAt=required') + 1],
    ).toBe('revisions.record:pages')
  })

  it('drops the revisions of a removed document and of a removed translation, inside the atomic group', () => {
    expect(stepsOf('deletePage')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.delete',
      'content.expect:pages?optional',
      'content.remove:pages',
      'revisions.remove:pages',
      'site.indexPath:pages',
      'site.announcePaths',
      'events.emit:page.deleted',
      'events.relay',
    ])
    const deletePage = preset.pipelines.find((pipeline) => pipeline.name === 'deletePage')
    expect(deletePage?.steps).toContainEqual({
      atomic: [
        'content.expect:pages?optional',
        'content.remove:pages',
        'revisions.remove:pages',
        'site.indexPath:pages',
      ],
    })
    expect(stepsOf('deletePageTranslation')).toContain('revisions.removeTranslation:pages')
  })

  it('builds the restore pipeline from the update pipeline behind its authorization, and emits a restored event', () => {
    expect(stepsOf('restorePageRevision')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'authz.keepFields:pages',
      'revisions.restore:pages',
      ...stepsOf('updatePage')
        .slice(4, -3)
        .map((step) => {
          if (typeof step !== 'string') return step
          if (step.startsWith('content.complete:')) return `${step}&origin=revision`
          return /^(validate\.(check|sanitize)|site\.indexPath):/.test(step) ? `${step}?origin=revision` : step
        }),
      'revisions.reportRestore',
      'events.emit:page.restored',
      'events.relay',
      'authz.fields:pages?shape=item',
    ])
  })

  it('reads the history with manage and writes it with write', () => {
    expect(stepsOf('pageRevisions')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      'authz.keepFields:pages',
      'revisions.list:pages',
    ])
    expect(stepsOf('pageRevision')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      'authz.keepFields:pages',
      'revisions.read:pages',
    ])
    expect(stepsOf('labelPageRevision')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.write',
      'authz.keepFields:pages',
      'revisions.label:pages',
    ])
  })

  it('covers every multi collection, not just pages, and leaves single collections alone', () => {
    expect(stepsOf('newsRevisions')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:news.manage',
      'authz.keepFields:news',
      'revisions.list:news',
    ])
    expect(stepsOf('restoreNewsRevision')).toContain('revisions.restore:news')
    expect(preset.pipelines.some((pipeline) => pipeline.name.startsWith('profileRevision'))).toBe(false)
  })

  it("routes the history under the collection's admin path and prunes on a cron", () => {
    expect(preset.triggers).toContainEqual({ http: 'GET /admin/pages/:id/revisions', pipeline: 'pageRevisions' })
    expect(preset.triggers).toContainEqual({
      http: 'POST /admin/news/:id/revisions/:revisionId/restore',
      pipeline: 'restoreNewsRevision',
    })
    expect(preset.triggers).toContainEqual({ cron: '15 4 * * *', pipeline: 'pruneRevisions' })
  })

  it('leaves every revision step out when the feature is off', () => {
    const off = definePreset({ modules: baseModules, features: [], collections })
    expect(
      off.pipelines
        .flatMap((pipeline) => pipelineSteps(pipeline.steps))
        .filter((step) => step.startsWith('revisions.')),
    ).toEqual([])
    expect(off.triggers.some((trigger) => trigger.pipeline === 'pruneRevisions')).toBe(false)
  })

  it('puts the revision record behind the content step whatever other features insert there', () => {
    const withDelivery = definePreset({
      modules: [
        ...modules,
        { use: '@michaelthielemann/kestrel-delivery-static' },
        { use: '@michaelthielemann/kestrel-renderer-nuxt' },
      ],
      features: ['delivery', 'revisions'],
      collections,
    })
    const update = pipelineSteps(withDelivery.pipelines.find((pipeline) => pipeline.name === 'updatePage')?.steps ?? [])
    expect(update.indexOf('revisions.record:pages')).toBe(
      update.indexOf('content.update:pages?expectedUpdatedAt=required') + 1,
    )
    expect(update).not.toContain('delivery.publish:pages')
    expect(update.slice(-2)).toEqual(['events.relay', 'authz.fields:pages?shape=item'])
  })
})

describe('definePreset user deletion', () => {
  const auditModules = [...baseModules, { use: '@michaelthielemann/kestrel-audit-persistence' }]
  const bothModules = [...auditModules, { use: '@michaelthielemann/kestrel-revisions-default' }]
  const stepsOf = (
    preset: { pipelines: { name: string; steps: readonly PipelineEntry<string>[] }[] },
    name: string,
  ): readonly string[] => pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [])

  it('emits user.deleted with the step result so the listeners see reassignTo', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(stepsOf(preset, 'deleteUser')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:users.manage',
      'authn.requireRecentAuth:300',
      'authn.deleteUser',
      'events.emit:user.deleted?with=result',
      'events.relay',
    ])
  })

  it('wires the revisions listener and its retry route behind users.manage, both verifying the target before reassigning', () => {
    const preset = definePreset({ modules: bothModules, features: ['revisions', 'audit'] })
    expect(stepsOf(preset, 'reassignRevisionAuthor')).toEqual([
      'authn.verifyUser:result.reassignTo',
      'revisions.reassignAuthor',
    ])
    expect(stepsOf(preset, 'retryReassignRevisionAuthor')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:users.manage',
      'authn.requireAbsentUser',
      'authn.verifyUser:reassignTo',
      'revisions.reassignAuthor',
      'events.emit:user.revisionsReassignRetried',
      'events.relay',
    ])
    expect(preset.triggers).toContainEqual({ event: 'user.deleted', pipeline: 'reassignRevisionAuthor' })
    expect(preset.triggers).toContainEqual({
      http: 'POST /admin/users/:id/revisions/reassign',
      pipeline: 'retryReassignRevisionAuthor',
    })
  })

  it('wires the audit listener and its retry route behind users.manage', () => {
    const preset = definePreset({ modules: bothModules, features: ['revisions', 'audit'] })
    expect(stepsOf(preset, 'anonymizeAuditUser')).toEqual(['audit.anonymize'])
    expect(stepsOf(preset, 'retryAnonymizeAuditUser')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:users.manage',
      'authn.requireRecentAuth:300',
      'authn.requireAbsentUser',
      'audit.anonymize',
      'events.emit:user.auditAnonymizeRetried',
      'events.relay',
    ])
    expect(preset.triggers).toContainEqual({ event: 'user.deleted', pipeline: 'anonymizeAuditUser' })
    expect(preset.triggers).toContainEqual({
      http: 'POST /admin/users/:id/audit/anonymize',
      pipeline: 'retryAnonymizeAuditUser',
    })
  })

  it('records who ran a repair without naming the deleted user, for each repair route that is wired', () => {
    const both = definePreset({ modules: bothModules, features: ['revisions', 'audit'] })
    expect(stepsOf(both, 'auditUserRepairs')).toEqual(['audit.recordActor'])
    expect(both.triggers).toContainEqual({ event: 'user.revisionsReassignRetried', pipeline: 'auditUserRepairs' })
    expect(both.triggers).toContainEqual({ event: 'user.auditAnonymizeRetried', pipeline: 'auditUserRepairs' })

    const auditOnly = definePreset({ modules: auditModules, features: ['audit'] })
    expect(auditOnly.triggers).toContainEqual({ event: 'user.auditAnonymizeRetried', pipeline: 'auditUserRepairs' })
    expect(
      auditOnly.triggers.some((trigger) => 'event' in trigger && trigger.event === 'user.revisionsReassignRetried'),
    ).toBe(false)
  })

  it('leaves both listeners out when neither feature is on', () => {
    const preset = definePreset({ modules: baseModules, features: [] })
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'reassignRevisionAuthor')).toBe(false)
    expect(preset.triggers.some((trigger) => trigger.pipeline === 'anonymizeAuditUser')).toBe(false)
  })

  it('emits user.updated with the step result when changes are recorded, so the audit entry carries the roles after the change', () => {
    const preset = definePreset({ modules: auditModules, features: ['audit'], audit: { recordChanges: true } })
    expect(stepsOf(preset, 'updateUser')).toContain('events.emit:user.updated?with=result')
    expect(stepsOf(preset, 'updateUser')).not.toContain('events.emit:user.updated')
  })

  it('records deleting content and translations, deleting media, saving settings, changing redirects, preparing a restore and applying migrations, each kind in its own pipeline', () => {
    const modules = [
      ...auditModules.map((entry) => {
        if (entry.use === '@michaelthielemann/kestrel-media-default')
          return { use: entry.use, config: { trashRetentionDays: 30 } }
        if (entry.use === '@michaelthielemann/kestrel-validate-jsonschema')
          return { use: entry.use, config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } } }
        return entry
      }),
      { use: '@michaelthielemann/kestrel-redirects-default' },
      { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
      { use: '@michaelthielemann/kestrel-migrations-default' },
    ]
    const collections = {
      pages: { kind: 'multi' as const, fields: { slug: {}, title: { localized: true } } },
      news: { kind: 'multi' as const, fields: { title: {} } },
    }
    const preset = definePreset({
      modules,
      features: ['audit', 'redirects', 'replication', 'migrations'],
      collections,
      audit: { recordChanges: true },
    })
    const listening = (pipeline: string) =>
      preset.triggers
        .filter((trigger) => trigger.pipeline === pipeline)
        .map((trigger) => ('event' in trigger ? trigger.event : ''))
    expect(listening('auditContentDeletions')).toEqual(['page.deleted', 'page.translationRemoved', 'news.deleted'])
    expect(listening('auditMediaDeletions')).toEqual(['media.deleted', 'media.trashed'])
    expect(listening('auditSettings')).toEqual(['settings.updated'])
    expect(listening('auditRedirects')).toEqual(['redirects.updated', 'redirects.autoRemoved'])
    expect(listening('auditRestore')).toEqual(['replication.restorePrepared'])
    expect(listening('auditMigrations')).toEqual(['migrations.applied'])
    for (const name of [
      'auditContentDeletions',
      'auditMediaDeletions',
      'auditSettings',
      'auditRedirects',
      'auditRestore',
      'auditMigrations',
    ])
      expect(stepsOf(preset, name), name).toEqual(['audit.recordAs:change'])
    expect(stepsOf(preset, 'setRedirects').slice(-3)).toEqual([
      'events.emit:redirects.updated',
      'events.relay',
      'authz.fields:redirects?shape=item',
    ])
    expect(stepsOf(preset, 'removeAutoRedirect').slice(-2)).toEqual([
      'events.emit:redirects.autoRemoved',
      'events.relay',
    ])
    expect(stepsOf(preset, 'replicationRestore').slice(-3)).toEqual([
      'replication.prepareRestore',
      'events.emit:replication.restorePrepared',
      'events.relay',
    ])
  })

  it('records no trashing without a media trash and nothing of a feature whose module is missing', () => {
    const preset = definePreset({ modules: auditModules, features: ['audit'], audit: { recordChanges: true } })
    const events = preset.triggers
      .filter(
        (trigger) =>
          trigger.pipeline.startsWith('audit') &&
          trigger.pipeline !== 'auditAuth' &&
          trigger.pipeline !== 'auditUsers' &&
          trigger.pipeline !== 'auditUserRepairs',
      )
      .map((trigger) => ('event' in trigger ? trigger.event : ''))
    expect(events).toEqual(['page.deleted', 'media.deleted', 'settings.updated'])
    expect(preset.pipelines.map((pipeline) => pipeline.name)).not.toContain('auditRedirects')
  })

  it('leaves one kind of recorded change out with exclude, together with its triggers', () => {
    const preset = definePreset({
      modules: auditModules,
      features: ['audit'],
      audit: { recordChanges: true },
      exclude: ['auditSettings', 'auditMediaDeletions'],
    })
    expect(preset.pipelines.map((pipeline) => pipeline.name)).not.toEqual(expect.arrayContaining(['auditSettings']))
    expect(
      preset.triggers.some(
        (trigger) => trigger.pipeline === 'auditSettings' || trigger.pipeline === 'auditMediaDeletions',
      ),
    ).toBe(false)
    expect(preset.triggers).toContainEqual({ event: 'page.deleted', pipeline: 'auditContentDeletions' })
  })

  it('composes exactly the same preset with the switch off or left out', () => {
    const modules = [
      ...auditModules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
          ? { use: entry.use, config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } } }
          : entry,
      ),
      { use: '@michaelthielemann/kestrel-redirects-default' },
      { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
      { use: '@michaelthielemann/kestrel-migrations-default' },
    ]
    const features = ['audit', 'redirects', 'replication', 'migrations'] as const
    const bare = definePreset({ modules, features })
    expect(definePreset({ modules, features, audit: { recordChanges: false } })).toEqual(bare)
    expect(definePreset({ modules, features, audit: {} })).toEqual(bare)
    const names = bare.pipelines.map((pipeline) => pipeline.name)
    for (const name of [
      'auditContentDeletions',
      'auditMediaDeletions',
      'auditSettings',
      'auditRedirects',
      'auditRestore',
      'auditMigrations',
    ])
      expect(names).not.toContain(name)
    for (const name of ['updateUser', 'setRedirects', 'removeAutoRedirect', 'replicationRestore']) {
      expect(
        stepsOf(bare, name).filter(
          (step) =>
            step.startsWith('events.emit:redirects.') ||
            step.startsWith('events.emit:replication.') ||
            step.includes('with=result'),
        ),
        name,
      ).toEqual([])
    }
    expect(stepsOf(bare, 'updateUser')).toContain('events.emit:user.updated')
  })

  it('refuses recordChanges without the audit feature, a value that is not a boolean and any other key', () => {
    expect(() => definePreset({ modules: baseModules, features: [], audit: { recordChanges: true } })).toThrow(
      'audit.recordChanges needs the feature "audit"',
    )
    const withAudit = (audit: { recordChanges?: boolean }) =>
      definePreset({ modules: auditModules, features: ['audit'], audit })
    // @ts-expect-error recordChanges is a boolean
    expect(() => withAudit({ recordChanges: 'yes' })).toThrow('audit.recordChanges must be true or false')
    // @ts-expect-error retentionDays belongs to presetModuleConfig()
    expect(() => withAudit({ retentionDays: 30 })).toThrow(
      'audit takes only recordChanges and recordTransferFailures, not "retentionDays"',
    )
    // @ts-expect-error audit is an object
    expect(() => withAudit(true)).toThrow('option audit must be an object')
    expect(() => definePreset({ modules: baseModules, features: [], audit: { recordChanges: false } })).not.toThrow()
    expect(() => definePreset({ modules: baseModules, features: [], audit: { recordTransferFailures: true } })).toThrow(
      'audit.recordTransferFailures needs the feature "audit"',
    )
    const codes = checkPreset({
      modules: baseModules,
      features: [],
      audit: { recordTransferFailures: true, recordChanges: true },
    }).problems.map((problem) => problem.code)
    expect(codes).toContain('preset/audit-transfer-failures-unused')
    expect(codes).toContain('preset/audit-changes-unused')
  })

  it('names the option when an audit change pipeline is excluded or overridden while it is off', () => {
    expect(() => definePreset({ modules: auditModules, features: ['audit'], exclude: ['auditSettings'] })).toThrow(
      'audit: { recordChanges: true } in definePreset()',
    )
  })

  it('composes the redirect, restore and migration recording from the features, not from the listed modules', () => {
    const features = ['audit', 'redirects', 'replication', 'migrations'] as const
    const modules = [
      ...auditModules.map((entry) =>
        entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
          ? { use: entry.use, config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } } }
          : entry,
      ),
      { use: '@michaelthielemann/kestrel-redirects-default' },
      { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
      { use: '@michaelthielemann/kestrel-migrations-default' },
    ]
    const names = (preset: ReturnType<typeof definePreset>) => preset.pipelines.map((pipeline) => pipeline.name)
    expect(names(definePreset({ modules, features: ['audit'], audit: { recordChanges: true } }))).not.toEqual(
      expect.arrayContaining(['auditRedirects']),
    )
    expect(names(definePreset({ modules, features, audit: { recordChanges: true } }))).toEqual(
      expect.arrayContaining(['auditRedirects', 'auditRestore', 'auditMigrations']),
    )
  })

  it('adds the audit prune cron only when the module carries retentionDays', () => {
    const without = definePreset({ modules: auditModules, features: ['audit'] })
    expect(without.pipelines.some((pipeline) => pipeline.name === 'pruneAudit')).toBe(false)
    expect(without.triggers.some((trigger) => trigger.pipeline === 'pruneAudit')).toBe(false)

    const withRetention = definePreset({
      modules: [...baseModules, { use: '@michaelthielemann/kestrel-audit-persistence', config: { retentionDays: 90 } }],
      features: ['audit'],
    })
    expect(stepsOf(withRetention, 'pruneAudit')).toEqual(['audit.prune'])
    expect(withRetention.triggers).toContainEqual({ cron: '45 4 * * *', pipeline: 'pruneAudit' })
  })

  it('reschedules the audit prune cron and explains a schedule without retentionDays', () => {
    const rescheduled = definePreset({
      modules: [...baseModules, { use: '@michaelthielemann/kestrel-audit-persistence', config: { retentionDays: 90 } }],
      features: ['audit'],
      schedules: { pruneAudit: '0 5 * * 0' },
    })
    expect(rescheduled.triggers).toContainEqual({ cron: '0 5 * * 0', pipeline: 'pruneAudit' })

    expect(() =>
      definePreset({ modules: auditModules, features: ['audit'], schedules: { pruneAudit: '0 5 * * 0' } }),
    ).toThrow(
      'preset: schedule for pipeline "pruneAudit" – module "@michaelthielemann/kestrel-audit-persistence" has no "retentionDays"',
    )
  })

  it("satisfies the events-queue feature's demand for an event trigger on its own", () => {
    const queued = definePreset({
      modules: withQueueInsteadOfDirect(bothModules),
      features: ['revisions', 'audit', 'eventsQueue'],
    })
    expect(queued.triggers).toContainEqual({ event: 'user.deleted', pipeline: 'reassignRevisionAuthor' })
    expect(queued.triggers).toContainEqual({ event: 'user.deleted', pipeline: 'anonymizeAuditUser' })
  })
})

describe('definePreset pages-optional boot', () => {
  const collectionsWithoutPages = { settings: { kind: 'single' as const, fields: {} } }

  it('boots without a pages collection: no resolvePage pipeline or GET /site/*path trigger', () => {
    const preset = definePreset({ modules: baseModules, features: [], collections: collectionsWithoutPages })
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'resolvePage')).toBeUndefined()
    expect(preset.triggers.some((trigger) => 'http' in trigger && trigger.pipeline === 'resolvePage')).toBe(false)
  })

  it("throws naming both the feature and 'pages' when a page-requiring feature is enabled without a pages collection", () => {
    const modules = [...baseModules, { use: '@michaelthielemann/kestrel-references-default' }]
    expect(() => definePreset({ modules, features: ['references'], collections: collectionsWithoutPages })).toThrow(
      'preset: feature "references" requires a "pages" collection',
    )
  })
})

describe('definePipeline', () => {
  it('accepts a registered step', () => {
    const pipeline = definePipeline({ name: 'x', steps: ['authn.requireUser'] })
    expect(pipeline.steps).toEqual(['authn.requireUser'])
  })

  it('rejects a misspelled step name at compile time', () => {
    // @ts-expect-error "authn.requireUsr" is not a registered step
    definePipeline({ name: 'x', steps: ['authn.requireUsr'] })
  })
})

describe('definePreset second factor', () => {
  it('limits the second-factor setup without the ratelimit feature in the list', () => {
    const modules = [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-mfa-totp', config: { secretKey: '5a'.repeat(32) } },
    ]
    const steps = definePreset({ modules, features: ['mfa'] }).pipelines.find(
      (pipeline) => pipeline.name === 'setupSecondFactor',
    )?.steps
    expect(steps).toEqual(['ratelimit.check:login', 'ratelimit.check:loginAccount', 'mfa.startSetup'])
  })
})

describe('definePreset HTML fields outside body', () => {
  const fieldTypes = {
    styledNote: {
      storage: 'json' as const,
      schema: { type: 'object', properties: { html: { type: 'string', format: 'html' } } },
    },
    rating: { storage: 'number' as const, schema: { type: 'integer', minimum: 1, maximum: 5 } },
    snippet: { storage: 'richtext' as const, schema: { type: 'string' } },
  }
  const collections: Record<string, CollectionModel> = {
    pages: { kind: 'multi', fields: { slug: { type: 'slug' }, title: 'text', body: 'json' } },
    talks: {
      kind: 'multi',
      fields: {
        title: 'text',
        description: { type: 'richtext' },
        note: { type: 'styledNote' },
        stars: { type: 'rating' },
        teaser: { type: 'snippet' },
      },
    },
    banner: { kind: 'single', fields: { headline: 'text', message: 'richtext', note: { type: 'styledNote' } } },
  }

  const withSchemas = (types: Record<string, CollectionModel>, features: readonly Feature[] = []) =>
    baseModules.map((entry) =>
      entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
        ? { ...entry, config: { schemas: presetSchemas({ features: [...features], collections: types, fieldTypes }) } }
        : entry,
    )

  function stepsOf(name: string, types = collections): readonly PipelineEntry[] | undefined {
    return definePreset({
      modules: withSchemas(types),
      features: [],
      collections: types,
      fieldTypes,
      unlimitedLogin: true,
    }).pipelines.find((pipeline) => pipeline.name === name)?.steps
  }

  it('sanitizes every richtext field of a multi collection on create and update, before the write', () => {
    for (const name of ['createTalks', 'updateTalks']) {
      const steps = stepsOf(name) ?? []
      expect(steps).toContain('validate.sanitizeHtml:description')
      expect(steps).toContain('validate.sanitizeHtml:teaser')
      const group = steps.findIndex((entry) => typeof entry !== 'string')
      for (const step of [
        'validate.sanitizeHtml:description',
        'validate.check:talks.description',
        'validate.sanitizeHtml:teaser',
        'validate.check:talks.teaser',
      ]) {
        expect(steps.slice(0, group), `${name}: ${step}`).toContain(step)
      }
    }
  })

  it('puts validate.sanitize between two checks for a field of a custom type whose schema marks HTML, and only a check for one without', () => {
    const steps = stepsOf('updateTalks') ?? []
    const at = steps.indexOf('validate.sanitize:talks.note')
    expect(steps.slice(at - 1, at + 2)).toEqual([
      'validate.check:talks.note',
      'validate.sanitize:talks.note',
      'validate.check:talks.note',
    ])
    expect(steps.filter((entry) => entry === 'validate.check:talks.stars')).toHaveLength(1)
    expect(steps).not.toContain('validate.sanitize:talks.stars')
    expect(steps).not.toContain('validate.sanitizeHtml:stars')
    expect(steps).not.toContain('validate.sanitize:talks.teaser')
  })

  it('sanitizes the HTML fields of a single collection in its set pipeline', () => {
    const steps = stepsOf('setBanner') ?? []
    expect(steps).toContain('validate.sanitizeHtml:message')
    expect(steps).toContain('validate.sanitize:banner.note')
    expect(steps).not.toContain('validate.sanitizeHtml:headline')
  })

  it('sanitizes the body of a single collection stored as rich text', () => {
    const withBody = { ...collections, imprint: { kind: 'single' as const, fields: { body: 'richtext' } } }
    const steps = stepsOf('setImprint', withBody) ?? []
    expect(steps).toContain('validate.sanitizeHtml:body')
    expect(steps).toContain('validate.check:imprint.body')
  })

  it('sanitizes the body of a collection stored as rich text as a whole, next to what its own schema marks', () => {
    const withBody = {
      ...collections,
      notices: { kind: 'multi' as const, fields: { title: 'text', body: 'richtext' } },
    }
    for (const name of ['createNotices', 'updateNotices']) {
      const steps = (stepsOf(name, withBody) ?? []).filter(
        (entry) => typeof entry === 'string' && entry.startsWith('validate.'),
      )
      expect(steps).toEqual([
        'validate.check:notices.body',
        'validate.sanitize:notices.body',
        'validate.check:notices.body',
        'validate.sanitizeHtml:body',
      ])
    }
  })

  it('sanitizes the HTML in the rows of a field shown as a repeater, between two checks', () => {
    const collectionsUi = {
      talks: {
        fieldOverrides: {
          extras: { type: 'repeater', options: { fields: { text: { type: 'richtext' } } } },
          links: { type: 'repeater', options: { fields: { target: { type: 'link' } } } },
        },
      },
    }
    const withRows = {
      ...collections,
      talks: { kind: 'multi' as const, fields: { title: 'text', extras: 'json', links: 'json' } },
    }
    const modules = [
      ...baseModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-validate-jsonschema'),
      {
        use: '@michaelthielemann/kestrel-validate-jsonschema',
        config: { schemas: presetSchemas({ features: [], collections: withRows, fieldTypes, collectionsUi }) },
      },
    ]
    const steps =
      definePreset({
        modules,
        features: [],
        collections: withRows,
        fieldTypes,
        collectionsUi,
        unlimitedLogin: true,
      }).pipelines.find((pipeline) => pipeline.name === 'updateTalks')?.steps ?? []
    const at = steps.indexOf('validate.sanitize:talks.extras')
    expect(steps.slice(at - 1, at + 2)).toEqual([
      'validate.check:talks.extras',
      'validate.sanitize:talks.extras',
      'validate.check:talks.extras',
    ])
    expect(steps).toContain('validate.check:talks.links')
    expect(steps).not.toContain('validate.sanitize:talks.links')
  })

  it('sanitizes the HTML fields of settings in setSettings', () => {
    const withSettings = {
      ...collections,
      settings: { kind: 'single' as const, fields: { title: 'text', footer: 'richtext', navigation: 'json' } },
    }
    const steps = stepsOf('setSettings', withSettings) ?? []
    expect(steps).toContain('validate.sanitizeHtml:footer')
    expect(steps.indexOf('validate.sanitizeHtml:footer')).toBeLessThan(
      steps.findIndex((entry) => typeof entry !== 'string'),
    )
  })

  it('sanitizes the HTML fields of redirects in setRedirects', () => {
    const withRedirects = {
      ...collections,
      redirects: {
        kind: 'single' as const,
        fields: { rules: 'json', intro: 'richtext', note: { type: 'styledNote' } },
      },
    }
    const modules = [
      ...withSchemas(withRedirects, ['redirects']),
      { use: '@michaelthielemann/kestrel-redirects-default' },
    ]
    const steps =
      definePreset({
        modules,
        features: ['redirects'],
        collections: withRedirects,
        fieldTypes,
        unlimitedLogin: true,
      }).pipelines.find((pipeline) => pipeline.name === 'setRedirects')?.steps ?? []
    expect(steps).toContain('validate.sanitizeHtml:intro')
    const at = steps.indexOf('validate.sanitize:redirects.note')
    expect(steps.slice(at - 1, at + 2)).toEqual([
      'validate.check:redirects.note',
      'validate.sanitize:redirects.note',
      'validate.check:redirects.note',
    ])
    const flat = steps.flatMap((entry) => (typeof entry === 'string' ? [entry] : [...entry.atomic]))
    expect(flat.indexOf('validate.sanitizeHtml:intro')).toBeLessThan(
      flat.indexOf('content.set:redirects?expectedUpdatedAt=required'),
    )
  })

  it('leaves body to its own checks and adds no sanitize step to a collection without HTML fields', () => {
    const steps = stepsOf('updatePage') ?? []
    expect(steps.filter((entry) => typeof entry === 'string' && entry.startsWith('validate.'))).toEqual([
      'validate.check:pages.body',
      'validate.sanitize:pages.body',
      'validate.check:pages.body',
    ])
  })
})

describe('delivery status per content type', () => {
  const preset = definePreset({
    modules: [
      ...baseModules,
      { use: '@michaelthielemann/kestrel-delivery-static' },
      { use: '@michaelthielemann/kestrel-renderer-nuxt' },
    ],
    features: ['delivery'],
    collections: {
      pages: { kind: 'multi', fields: { title: { type: 'string' } } },
      posts: { kind: 'multi', fields: { title: { type: 'string' } } },
    },
  })

  it.each([
    ['pages', 'pageTypeStatus'],
    ['posts', 'postsTypeStatus'],
  ])('answers %s only to who manages the type', (type, name) => {
    expect(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      `authz.require:${type}.manage`,
      `delivery.readTypeStatus:${type}`,
    ])
    expect(preset.triggers).toContainEqual({ http: `GET /admin/delivery-status/${type}`, pipeline: name })
  })
})
