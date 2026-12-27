import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { presetModuleConfig } from './config'
import type { ModuleEntry, PresetModuleConfigOptions } from './config'
import { checkPreset, definePreset, delaysFor, lanesFor } from './index'
import type { Feature } from './index'
import { contentModel, contentTypes, features } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import collectionsUi from '../../../playground/shared/collections-ui'

const DATA_DIR = '/srv/kestrel/data'
const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'
const queued: Feature[] = [...features, 'eventsQueue']

function options(extra: Partial<PresetModuleConfigOptions> = {}): PresetModuleConfigOptions {
  return {
    dataDir: DATA_DIR,
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: resolve(DATA_DIR, 'blobs') } },
    model: contentModel,
    features,
    fieldTypes,
    collectionsUi,
    replication: { siteId: 'test' },
    roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'] },
    bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    ...extra,
  }
}

function configOf(modules: readonly ModuleEntry[], name: string): Record<string, unknown> {
  const entry = modules.find((candidate) => candidate.use === `@michaelthielemann/kestrel-${name}`)
  const config = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null ? { ...config } : {}
}

function composed(extra: Partial<PresetModuleConfigOptions> = {}) {
  const chosen = extra.features ?? features
  const modules = presetModuleConfig(options(extra))
  const preset = definePreset({ modules, features: chosen, collections: contentTypes, collectionsUi, fieldTypes })
  return {
    pipelines: Object.fromEntries(preset.pipelines.map((pipeline) => [pipeline.name, pipelineSteps(pipeline.steps)])),
    triggers: preset.triggers,
  }
}

beforeEach(() => {
  vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://example.org')
  vi.stubEnv('KESTREL_ROBOTS_POLICY', 'allow')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the preset without the search option', () => {
  it('configures no search and reserves no folder for it', () => {
    for (const extra of [{}, { search: false }]) {
      const modules = presetModuleConfig(options(extra))
      expect(configOf(modules, 'delivery-static')).not.toHaveProperty('search')
      expect(configOf(modules, 'delivery-static')).not.toHaveProperty('unlistedPaths')
      for (const name of ['delivery-static', 'site-default', 'redirects-default'])
        expect(configOf(modules, name).reservedPaths, name).not.toContain('/_search')
    }
  })

  it('composes exactly what it composes without the option', () => {
    const plain = composed({ features: queued })
    const off = composed({ features: queued, search: false })
    expect(off.pipelines).toEqual(plain.pipelines)
    expect(off.triggers).toEqual(plain.triggers)
    expect(Object.keys(plain.pipelines)).not.toContain('serveSearchIndex')
    expect(Object.keys(plain.pipelines)).not.toContain('refreshSearch')
  })
})

describe('the preset with the search option', () => {
  it('turns the search of delivery-static on, with the limits given, and reserves its folder', () => {
    const modules = presetModuleConfig(options({ search: true }))
    const collections = { pages: { label: { de: 'Seiten', en: 'Pages' } }, blog: { label: { de: 'Blog', en: 'Blog' } } }
    expect(configOf(modules, 'delivery-static').search).toEqual({ enabled: true, collections })
    for (const name of ['delivery-static', 'site-default', 'redirects-default'])
      expect(configOf(modules, name).reservedPaths, name).toContain('/_search')
    const limited = presetModuleConfig(options({ search: { maxTextChars: 500, warnBytes: 1024 } }))
    expect(configOf(limited, 'delivery-static').search).toEqual({
      enabled: true,
      collections,
      maxTextChars: 500,
      warnBytes: 1024,
    })
  })

  it('serves the index files with the field cut and the headers of the other exported files', () => {
    const preset = composed({ search: true })
    expect(preset.pipelines.serveSearchIndex).toEqual(['delivery.readSearchIndex', 'authz.fields:indexFile?shape=file'])
    expect(preset.triggers).toContainEqual({ http: 'GET /_search/:file', pipeline: 'serveSearchIndex' })
    expect(configOf(presetModuleConfig(options({ search: true })), 'authz-roles').anonymousFields).toMatchObject({
      indexFile: ['headers.cache-control', 'headers.etag'],
    })
  })

  it('leaves the export to the background loop without a queue', () => {
    const preset = composed({ search: true })
    expect(preset.pipelines).not.toHaveProperty('refreshSearch')
  })

  it('exports in the pages lane, behind the re-renders, when the queue runs the delivery', () => {
    const preset = composed({ features: queued, search: true })
    expect(preset.pipelines.refreshSearch).toContain('delivery.exportSearchIndex')
    expect(preset.triggers).toContainEqual({ event: 'delivery.searchStale', pipeline: 'refreshSearch' })
    const queue = configOf(presetModuleConfig(options({ features: queued, search: true })), 'events-queue')
    expect(queue.lanes).toMatchObject({ pages: ['republishOutput', 'refreshLlms', 'refreshSearch'] })
    expect(queue.delayMs).toEqual({
      refreshIndexes: 1000,
      refreshLlms: 3000,
      refreshSearch: 3000,
      refreshRedirects: 1000,
    })
    expect(lanesFor(queued, { search: true }).pages).toContain('refreshSearch')
    expect(delaysFor(queued, { search: true })).toHaveProperty('refreshSearch', 3000)
    expect(delaysFor(queued)).not.toHaveProperty('refreshSearch')
  })

  it('refuses a queue that runs the export outside the lane of the re-renders', () => {
    const modules = presetModuleConfig(options({ features: queued, search: true })).map((entry) =>
      entry.use === '@michaelthielemann/kestrel-events-queue'
        ? {
            use: entry.use,
            config: { ...configOf([entry], 'events-queue'), lanes: { ...lanesFor(queued), other: ['refreshSearch'] } },
          }
        : entry,
    )
    const problems = checkPreset({
      modules,
      features: queued,
      collections: contentTypes,
      collectionsUi,
      fieldTypes,
    }).problems.map((problem) => problem.code)
    expect(problems).toContain('preset/page-renders-lane')
  })

  it('needs the delivery feature', () => {
    expect(() =>
      presetModuleConfig(
        options({
          features: features.filter((feature) => feature !== 'delivery' && feature !== 'redirects'),
          search: true,
        }),
      ),
    ).toThrow(/search needs the "delivery" feature/)
    const modules = presetModuleConfig(options({ search: true }))
    const problems = checkPreset({
      modules,
      features: features.filter((feature) => feature !== 'delivery'),
      collections: contentTypes,
      collectionsUi,
      fieldTypes,
    }).problems.map((problem) => problem.code)
    expect(problems).toContain('preset/search-without-delivery')
  })
})

describe('unlistedPaths', () => {
  it('is handed to delivery-static, with and without the search', () => {
    for (const search of [false, true]) {
      const modules = presetModuleConfig(options({ search, unlistedPaths: ['/intern', '/en/staff'] }))
      expect(configOf(modules, 'delivery-static').unlistedPaths).toEqual(['/intern', '/en/staff'])
    }
  })
})
