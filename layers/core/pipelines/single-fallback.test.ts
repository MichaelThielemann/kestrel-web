import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { definePreset } from './index'
import { checkPreset } from './checkPreset'
import type { CollectionModel, PresetOptions } from './checkPreset'

const modules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema' },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const collections: Record<string, CollectionModel> = {
  settings: { kind: 'single', fields: { siteTitle: { type: 'text', localized: true } } },
  banner: { kind: 'single', fields: { text: { type: 'text', localized: true } } },
  notes: { kind: 'multi', fields: { text: { type: 'text', localized: true } } },
  redirects: { kind: 'single', fields: { rules: { type: 'json' } } },
  notice: {
    kind: 'single',
    fields: { text: { type: 'text', localized: true }, status: { type: 'enum', values: ['draft', 'published'] } },
  },
}

const options = (singlesWithFallback?: readonly string[]): PresetOptions => ({
  modules,
  features: [],
  collections,
  ...(singlesWithFallback === undefined ? {} : { singlesWithFallback }),
})

function contentGets(singlesWithFallback?: readonly string[]): Record<string, string[]> {
  return Object.fromEntries(
    definePreset(options(singlesWithFallback)).pipelines.flatMap((pipeline) => {
      const reads = pipelineSteps(pipeline.steps).filter((step) => /^content\.get:(settings|banner)(\?|$)/.test(step))
      return reads.length === 0 ? [] : [[pipeline.name, reads]]
    }),
  )
}

describe('definePreset singlesWithFallback', () => {
  it('changes nothing when it is not set or empty', () => {
    const plain = {
      getSettings: ['content.get:settings'],
      getAnySettings: ['content.get:settings'],
      getBanner: ['content.get:banner'],
      getAnyBanner: ['content.get:banner'],
    }
    expect(contentGets()).toMatchObject(plain)
    expect(contentGets([])).toMatchObject(plain)
  })

  it('lets only the public read of each named single fall back to the default language', () => {
    expect(contentGets(['settings', 'banner'])).toMatchObject({
      getSettings: ['content.get:settings?fallback=true'],
      getBanner: ['content.get:banner?fallback=true'],
    })
  })

  it('leaves the editor reads, which fill the forms of every language, without a fallback', () => {
    const gets = contentGets(['settings', 'banner'])
    expect(gets.getAnySettings).toEqual(['content.get:settings'])
    expect(gets.getAnyBanner).toEqual(['content.get:banner'])
  })

  it('leaves a single that is not named as it is', () => {
    expect(contentGets(['banner']).getSettings).toEqual(['content.get:settings'])
  })

  it.each([
    ['an unknown name', 'footer', 'preset: singlesWithFallback names "footer", which is no collection'],
    ['a list collection', 'notes', 'preset: singlesWithFallback names "notes", which is a list collection'],
    ['the redirects', 'redirects', 'preset: singlesWithFallback names "redirects", whose rules have no languages'],
  ])('refuses %s with cause and fix', (_, name, message) => {
    const problems = checkPreset(options([name])).problems.filter(
      (problem) => problem.code === 'preset/single-fallback',
    )
    expect(problems.map((problem) => problem.message)).toEqual([message])
    expect(problems[0]?.hint).toBeTruthy()
    expect(() => definePreset(options([name]))).toThrow(message)
  })

  const problemsOf = (changes: Partial<PresetOptions>, names: readonly string[]) =>
    checkPreset({ ...options(names), ...changes }).problems.filter(
      (problem) => problem.code === 'preset/single-fallback',
    )

  it('refuses a single whose public read is filtered by the publication state, and leaves the read as it is', () => {
    const [problem, ...more] = problemsOf({}, ['notice'])
    expect(more).toEqual([])
    expect(problem?.message).toBe(
      'preset: singlesWithFallback names "notice", whose public read is filtered by the publication state, and a filtered read takes no fallback',
    )
    expect(problem?.hint).toBe('leave "notice" out of singlesWithFallback')
    const read = checkPreset(options(['notice'])).preset.pipelines.find((pipeline) => pipeline.name === 'getNotice')
    expect(read === undefined ? [] : pipelineSteps(read.steps)).toContain('content.get:notice?status=published')
  })

  it.each([
    ['banner', 'getBanner'],
    ['settings', 'getSettings'],
  ] as const)('refuses %s while its public read is excluded', (name, read) => {
    const [problem] = problemsOf({ exclude: [read] }, [name])
    expect(problem?.message).toBe(
      `preset: singlesWithFallback names "${name}", whose public read "${read}" is excluded, so the option has no effect there`,
    )
    expect(problem?.hint).toBe(`leave "${name}" out of singlesWithFallback, or "${read}" out of exclude`)
  })

  it('says that settings is missing from the collections option when they are not given', () => {
    const [problem] = checkPreset({ modules, features: [], singlesWithFallback: ['settings'] }).problems.filter(
      (found) => found.code === 'preset/single-fallback',
    )
    expect(problem?.message).toBe(
      'preset: singlesWithFallback names "settings", which is missing from the collections option',
    )
    expect(problem?.hint).toBe('pass your contentTypes as collections')
  })
})
