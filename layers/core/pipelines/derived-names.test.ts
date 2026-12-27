import { describe, expect, it } from 'vitest'
import { contentTypes } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { checkPreset, definePreset, presetBulkConfig, presetModuleConfig, presetTransferConfig } from './index'
import type { CollectionModel, Feature } from './index'
import { derivedPipelineName } from './derived-names'

const WITH_TRANSFER: Feature[] = ['references', 'redirects', 'eventsQueue', 'transfer']
const notes: CollectionModel = { kind: 'multi', fields: { title: { type: 'text' } } }
const facts: CollectionModel = { kind: 'single', fields: { title: { type: 'text' } } }

function optionsFor(features: readonly Feature[], extra: Record<string, CollectionModel>) {
  const collections: Record<string, CollectionModel> = { ...contentTypes, ...extra }
  const modules = presetModuleConfig({
    dataDir: '/tmp/kestrel-derived-names',
    blobstore: {
      use: '@michaelthielemann/kestrel-blobstore-filesystem',
      config: { root: '/tmp/kestrel-derived-names/blobs' },
    },
    model: { locales: ['de'], defaultLocale: 'de', types: collections },
    features,
    fieldTypes,
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'x' },
  })
  return { modules, features, collections, fieldTypes, unlimitedLogin: true }
}

function taken(features: readonly Feature[], extra: Record<string, CollectionModel>) {
  return checkPreset(optionsFor(features, extra)).problems.filter(
    (problem) => problem.code === 'preset/derived-name-taken',
  )
}

describe('derivedPipelineName', () => {
  it('joins the parts of a name with capitals, and keeps a name without a separator', () => {
    expect(derivedPipelineName('import', 'createCase_studies')).toBe('importCreateCaseStudies')
    expect(derivedPipelineName('export', 'Case_studies')).toBe('exportCaseStudies')
    expect(derivedPipelineName('bulk', 'transitionCase_studiesPublish')).toBe('bulkTransitionCaseStudiesPublish')
    expect(derivedPipelineName('import', 'create_drafts')).toBe('importCreateDrafts')
    expect(derivedPipelineName('import', 'createPage')).toBe('importCreatePage')
  })

  it('names the pipelines that import, export and change entries of a collection alike', () => {
    const options = { features: WITH_TRANSFER, collections: { case_studies: notes, site_facts: facts } }
    const { routes, exports } = presetTransferConfig(options)
    expect(routes.filter((route) => route.collection !== undefined).map((route) => route.pipeline)).toEqual([
      'importCreateCaseStudies',
      'importUpdateCaseStudies',
      'importSetSiteFacts',
    ])
    expect(exports.filter((route) => route.collection !== undefined).map((route) => route.pipeline)).toEqual([
      'exportCaseStudies',
      'exportSiteFacts',
    ])
    expect(
      presetBulkConfig(options)
        .routes.filter((route) => route.collection !== undefined)
        .map((route) => route.pipeline),
    ).toEqual(['bulkDeleteCaseStudies'])
  })
})

describe('checkPreset with collections whose derived pipelines get the same name', () => {
  const same = { top_10: notes, top10: notes }

  it.each([
    ['transfer', WITH_TRANSFER],
    ['bulk', ['bulk']],
  ] as [string, Feature[]][])(
    'refuses two collections with the feature %s, once, with the cause and the fix',
    (_label, features) => {
      const problems = taken(features, same)
      expect(problems).toHaveLength(1)
      expect(problems[0]?.message).toContain('"top_10"')
      expect(problems[0]?.message).toContain('"top10"')
      expect(problems[0]?.message).toContain('rename one of them')
      expect(problems[0]?.pipeline).toBe(features === WITH_TRANSFER ? 'importCreateTop10' : 'bulkDeleteTop10')
      expect(() => definePreset(optionsFor(features, same))).toThrow('top_10')
    },
  )

  it('refuses a collection that takes the name of the export of the media library', () => {
    const problems = taken(WITH_TRANSFER, { media_items: notes })
    expect(problems.map((problem) => problem.pipeline)).toEqual(['exportMediaItems'])
    expect(problems[0]?.message).toContain('"media_items"')
    expect(problems[0]?.message).toContain('the media library')
  })

  it('accepts the two collections without a feature that derives pipelines, and accepts an underscore with both', () => {
    expect(taken(['eventsQueue'], same)).toEqual([])
    expect(taken([...WITH_TRANSFER, 'bulk'], { case_studies: notes, press_releases: notes })).toEqual([])
  })
})
