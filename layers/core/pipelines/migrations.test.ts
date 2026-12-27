import { describe, expect, it } from 'vitest'
import type { PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { definePreset } from './index'
import type { CollectionModel, Feature } from './index'
import { clearHostWarnings, collectedHostWarnings } from '../config/host-warnings'

const pages: CollectionModel = {
  kind: 'multi',
  fields: {
    slug: { type: 'slug', localized: true },
    title: { localized: true },
    body: { localized: true },
    status: { localized: true },
  },
}
const posts: CollectionModel = { kind: 'multi', fields: { title: {} } }

const modules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
  },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-references-default' },
  { use: '@michaelthielemann/kestrel-links-default' },
  { use: '@michaelthielemann/kestrel-migrations-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const REBUILD = 'rebuildIndexesAfterMigrations'

function wiring(
  features: Feature[],
  collections: Record<string, CollectionModel>,
): { steps: readonly PipelineEntry[] | undefined; triggers: string[] } {
  const preset = definePreset({ modules, features, collections })
  return {
    steps: preset.pipelines.find((pipeline) => pipeline.name === REBUILD)?.steps,
    triggers: preset.triggers
      .filter((trigger) => 'event' in trigger && trigger.event === 'migrations.applied')
      .map((trigger) => trigger.pipeline),
  }
}

describe('index rebuild after migrations', () => {
  it('rebuilds and rescans the reference index, then rebuilds the link index, on migrations.applied', () => {
    const { steps, triggers } = wiring(['migrations', 'references', 'links'], { pages })
    expect(steps).toEqual(['references.rebuild', 'references.scan', 'links.rebuild'])
    expect(triggers).toEqual(expect.arrayContaining([REBUILD, 'rebuildPathsAfterMigrations']))
  })

  it('leaves the path rebuild after migrations as its own pipeline', () => {
    const preset = definePreset({
      modules,
      features: ['migrations', 'references', 'links'],
      collections: { pages, posts },
    })
    const paths = preset.pipelines.find((pipeline) => pipeline.name === 'rebuildPathsAfterMigrations')?.steps ?? []
    expect(JSON.stringify(paths)).not.toMatch(/references\.|links\./)
  })

  it('holds only the steps of the index features that are enabled', () => {
    expect(wiring(['migrations', 'references'], { pages }).steps).toEqual(['references.rebuild', 'references.scan'])
    expect(wiring(['migrations', 'links'], { pages }).steps).toEqual(['links.rebuild'])
  })

  it('composes neither pipeline nor trigger without an index feature or without migrations', () => {
    for (const features of [['migrations'], ['references', 'links']] satisfies Feature[][]) {
      const { steps, triggers } = wiring(features, { pages })
      expect(steps, features.join(',')).toBeUndefined()
      expect(triggers, features.join(',')).not.toContain(REBUILD)
    }
  })
})

describe('migrations on restore', () => {
  const withRevisions = [...modules, { use: '@michaelthielemann/kestrel-revisions-default' }]

  function restoreSteps(features: Feature[], migrateOnRestore?: boolean): string[] {
    const preset = definePreset({
      modules: withRevisions,
      features,
      collections: { pages, posts },
      ...(migrateOnRestore === undefined ? {} : { migrateOnRestore }),
    })
    const steps = preset.pipelines.find((pipeline) => pipeline.name === 'restorePageRevision')?.steps ?? []
    return steps.flatMap((step) => (typeof step === 'string' ? [step] : []))
  }

  it('runs migrations.upgrade right after revisions.restore with the migrations feature, with or without the option', () => {
    const steps = restoreSteps(['migrations', 'revisions'])
    expect(steps).toEqual(restoreSteps(['migrations', 'revisions'], true))
    const restore = steps.indexOf('revisions.restore:pages')
    expect(restore).toBeGreaterThanOrEqual(0)
    expect(steps[restore + 1]).toBe('migrations.upgrade:pages')
  })

  it('upgrades every revisioned collection in its own restore pipeline', () => {
    const preset = definePreset({
      modules: withRevisions,
      features: ['migrations', 'revisions'],
      collections: { pages, posts },
      migrateOnRestore: true,
    })
    const steps = preset.pipelines.find((pipeline) => pipeline.name === 'restorePostsRevision')?.steps ?? []
    expect(steps.indexOf('migrations.upgrade:posts')).toBe(steps.indexOf('revisions.restore:posts') + 1)
  })

  it('leaves the restore pipeline unchanged with the option set to false or without the migrations feature', () => {
    const plain = restoreSteps(['revisions'])
    expect(plain.some((step) => step.startsWith('migrations.upgrade'))).toBe(false)
    expect(restoreSteps(['migrations', 'revisions'], false)).toEqual(plain)
    expect(restoreSteps(['revisions'])).toEqual(plain)
    expect(restoreSteps(['revisions'], true)).toEqual(plain)
  })

  it('warns when migrateOnRestore is set without the migrations or the revisions feature', () => {
    clearHostWarnings()
    try {
      const unused = (): string[] =>
        collectedHostWarnings()
          .map((warning) => warning.message)
          .filter((message) => message.includes('migrateOnRestore'))
      restoreSteps(['revisions'], true)
      expect(unused()).toHaveLength(1)
      clearHostWarnings()
      definePreset({ modules: withRevisions, features: ['migrations'], collections: { pages }, migrateOnRestore: true })
      expect(unused()).toHaveLength(1)
      clearHostWarnings()
      restoreSteps(['migrations', 'revisions'], true)
      restoreSteps(['revisions'])
      expect(
        collectedHostWarnings()
          .map((warning) => warning.message)
          .filter((message) => message.includes('migrateOnRestore')),
      ).toEqual([])
    } finally {
      clearHostWarnings()
    }
  })
})
