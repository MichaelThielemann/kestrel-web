import { describe, expect, it } from 'vitest'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { checkPreset, definePreset, requirePrecondition } from './index'
import type { CollectionModel, PresetEntry, PresetStep } from './index'
import { syntheticContentTypes } from './__fixtures__/synthetic-collections'
import { EXPORT_DIR, syntheticFeatures, syntheticModules } from './__fixtures__/golden-cases'
import { guardedWriteTarget, requiresPrecondition, servedPipelines } from './precondition'

const modules = syntheticModules
const features = syntheticFeatures
const collections = syntheticContentTypes
const base = { modules, features, collections, exportDir: EXPORT_DIR }

const WRITE = /^content\.(?:set|update|removeTranslation):/

function writes(preset: ReturnType<typeof definePreset>): Map<string, string[]> {
  return new Map(
    preset.pipelines.map((pipeline) => [
      pipeline.name,
      pipelineSteps(pipeline.steps).filter((step) => WRITE.test(step)),
    ]),
  )
}

describe('content writes require the stored version', () => {
  it('puts expectedUpdatedAt=required on every content write served over HTTP, inside atomic groups too', () => {
    const preset = definePreset(base)
    const found = [...writes(preset)].filter(([, steps]) => steps.length > 0)
    expect(found.map(([name]) => name).sort()).toEqual([
      'deleteNewsTranslation',
      'deletePageTranslation',
      'setNotifications',
      'setProfile',
      'setRedirects',
      'setSettings',
      'updateNews',
      'updatePage',
    ])
    for (const [name, steps] of found)
      for (const step of steps) expect(step, name).toMatch(/\?expectedUpdatedAt=required$/)
    expect(writes(preset).get('updatePage')).toEqual(['content.update:pages?expectedUpdatedAt=required'])
    expect(writes(preset).get('setProfile')).toEqual(['content.set:profile?expectedUpdatedAt=required'])
    expect(writes(preset).get('deleteNewsTranslation')).toEqual([
      'content.removeTranslation:news?expectedUpdatedAt=required',
    ])
  })

  it('compares the version of a delete when one is sent, before anything else in its atomic group', () => {
    const steps = (name: string) =>
      definePreset({ ...base, lastWriteWins: ['news'] })
        .pipelines.find((pipeline) => pipeline.name === name)
        ?.steps.find((entry) => typeof entry !== 'string')
    expect(steps('deletePage')).toHaveProperty(['atomic', 0], 'content.expect:pages?optional')
    expect(steps('deleteNews')).toHaveProperty(['atomic', 0], 'content.expect:news?optional')
  })

  it('leaves the writes of the collections in lastWriteWins as they are, and only those', () => {
    const preset = definePreset({ ...base, lastWriteWins: ['redirects', 'profile'] })
    expect(writes(preset).get('setRedirects')).toEqual(['content.set:redirects'])
    expect(writes(preset).get('setProfile')).toEqual(['content.set:profile'])
    expect(writes(preset).get('setSettings')).toEqual(['content.set:settings?expectedUpdatedAt=required'])
    expect(writes(preset).get('updateNews')).toEqual(['content.update:news?expectedUpdatedAt=required'])
  })

  it('reports an override that writes without requiring it, naming both ways out, and accepts one written with requirePrecondition()', () => {
    const steps: PresetEntry<PresetStep>[] = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:profile.write',
      { atomic: ['content.complete:profile', 'content.set:profile'] },
      'events.emit:profile.updated',
      'events.relay',
    ]
    const { problems } = checkPreset({ ...base, overrides: { setProfile: steps } })
    const reported = problems.filter((problem) => problem.code === 'preset/write-without-precondition')
    expect(reported.map((problem) => problem.pipeline)).toEqual(['setProfile'])
    expect(reported[0]?.message).toContain(
      'write "content.set:profile?expectedUpdatedAt=required" (requirePrecondition()), or list "profile" in lastWriteWins',
    )
    const fixed: PresetEntry<PresetStep>[] = [
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:profile.write',
      { atomic: ['content.complete:profile', requirePrecondition('content.set:profile')] },
      'events.emit:profile.updated',
      'events.relay',
    ]
    expect(checkPreset({ ...base, overrides: { setProfile: fixed } }).problems).toEqual([])
    expect(checkPreset({ ...base, overrides: { setProfile: steps }, lastWriteWins: ['profile'] }).problems).toEqual([])
  })

  it('reports a lastWriteWins entry that no pipeline writes', () => {
    const loose: Record<string, CollectionModel> = collections
    const { problems } = checkPreset({ ...base, collections: loose, lastWriteWins: ['profiles'] })
    expect(
      problems.filter((problem) => problem.code === 'preset/last-write-wins-unknown').map((problem) => problem.message),
    ).toEqual([
      'preset: lastWriteWins names "profiles", which no pipeline writes – remove it, or check the name of the collection',
    ])
  })

  it('accepts the singles the base composes in lastWriteWins without them in collections', () => {
    const own = Object.fromEntries(
      Object.entries(collections).filter(([name]) => name !== 'settings' && name !== 'redirects'),
    )
    expect(Object.keys(own)).not.toContain('settings')
    const { problems } = checkPreset({ ...base, collections: own, lastWriteWins: ['settings', 'redirects'] })
    expect(problems.filter((problem) => problem.code === 'preset/last-write-wins-unknown')).toEqual([])
    const preset = definePreset({ ...base, collections: own, lastWriteWins: ['settings', 'redirects'] })
    expect(writes(preset).get('setSettings')).toEqual(['content.set:settings'])
    expect(writes(preset).get('setRedirects')).toEqual(['content.set:redirects'])
  })

  it('serves only the pipelines no event or schedule runs', () => {
    expect([
      ...servedPipelines([
        { http: 'PUT /a', pipeline: 'a' },
        { http: 'PUT /b', pipeline: 'b' },
        { event: 'x.updated', pipeline: 'b' },
        { cron: '* * * * *', pipeline: 'c' },
      ]),
    ]).toEqual(['a'])
  })
})

describe('texts of a media item require the stored version', () => {
  const stepsOf = (preset: ReturnType<typeof definePreset>, name: string) =>
    pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [])
  const BARE: PresetEntry<PresetStep>[] = [
    'authn.requireUser',
    'authz.requireRole',
    'authz.require:media.write',
    'media.update',
    'events.emit:media.updated',
  ]

  it('puts media.expectTexts directly before media.update, and leaves it out with media in lastWriteWins', () => {
    const steps = stepsOf(definePreset(base), 'updateMedia')
    expect(steps.indexOf('media.expectTexts')).toBeGreaterThan(steps.indexOf('authz.require:media.write'))
    expect(steps.indexOf('media.update')).toBe(steps.indexOf('media.expectTexts') + 1)
    const { problems, preset } = checkPreset({ ...base, lastWriteWins: ['media'] })
    expect(problems).toEqual([])
    expect(stepsOf(preset, 'updateMedia')).not.toContain('media.expectTexts')
    expect(writes(preset).get('updatePage')).toEqual(['content.update:pages?expectedUpdatedAt=required'])
  })

  it('reports an override that writes a media item without media.expectTexts, naming both ways out, and accepts one with it', () => {
    const reported = checkPreset({ ...base, overrides: { updateMedia: BARE } }).problems.filter(
      (problem) => problem.code === 'preset/write-without-precondition',
    )
    expect(reported.map((problem) => problem.pipeline)).toEqual(['updateMedia'])
    expect(reported[0]?.message).toContain('put "media.expectTexts" before it, or list "media" in lastWriteWins')
    const guarded = BARE.flatMap((step): PresetEntry<PresetStep>[] =>
      step === 'media.update' ? ['media.expectTexts', step] : [step],
    )
    expect(
      checkPreset({ ...base, overrides: { updateMedia: guarded } }).problems.filter(
        (problem) => problem.code === 'preset/write-without-precondition',
      ),
    ).toEqual([])
    expect(
      checkPreset({ ...base, overrides: { updateMedia: BARE }, lastWriteWins: ['media'] }).problems.filter(
        (problem) => problem.code === 'preset/write-without-precondition',
      ),
    ).toEqual([])
  })
})

describe('framing of an image requires the stored version', () => {
  const imageBase = {
    ...base,
    modules: [...modules, { use: '@michaelthielemann/kestrel-images-default' }],
    features: [...features, 'images' as const],
  }
  const stepsOf = (preset: ReturnType<typeof definePreset>, name: string) =>
    pipelineSteps(preset.pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [])
  const BARE: PresetEntry<PresetStep>[] = [
    'authn.requireUser',
    'authz.requireRole',
    'authz.require:media.write',
    'images.setFraming',
    'images.generate',
    'media.get',
    'images.attach',
  ]
  const unguarded = (options: Parameters<typeof checkPreset>[0]) =>
    checkPreset(options).problems.filter((problem) => problem.code === 'preset/write-without-precondition')

  it('puts images.expectFraming directly before images.setFraming, and leaves it out with media in lastWriteWins', () => {
    const steps = stepsOf(definePreset(imageBase), 'setMediaFraming')
    expect(steps.indexOf('images.setFraming')).toBe(steps.indexOf('images.expectFraming') + 1)
    const { problems, preset } = checkPreset({ ...imageBase, lastWriteWins: ['media'] })
    expect(problems).toEqual([])
    expect(stepsOf(preset, 'setMediaFraming')).not.toContain('images.expectFraming')
  })

  it('reports an override that stores a framing without images.expectFraming, naming both ways out, and accepts one with it', () => {
    const reported = unguarded({ ...imageBase, overrides: { setMediaFraming: BARE } })
    expect(reported.map((problem) => problem.pipeline)).toEqual(['setMediaFraming'])
    expect(reported[0]?.message).toContain('put "images.expectFraming" before it, or list "media" in lastWriteWins')
    const guarded = BARE.flatMap((step): PresetEntry<PresetStep>[] =>
      step === 'images.setFraming' ? ['images.expectFraming', step] : [step],
    )
    expect(unguarded({ ...imageBase, overrides: { setMediaFraming: guarded } })).toEqual([])
    expect(unguarded({ ...imageBase, overrides: { setMediaFraming: BARE }, lastWriteWins: ['media'] })).toEqual([])
  })
})

describe('requirePrecondition', () => {
  it('adds the parameter once', () => {
    expect(requirePrecondition('content.update:pages')).toBe('content.update:pages?expectedUpdatedAt=required')
    expect(requirePrecondition(requirePrecondition('content.set:settings'))).toBe(
      'content.set:settings?expectedUpdatedAt=required',
    )
  })

  it('reads the collection by the part before the query', () => {
    expect(guardedWriteTarget('content.removeTranslation:pages?expectedUpdatedAt=required')).toBe('pages')
    expect(guardedWriteTarget('content.get:pages')).toBeUndefined()
    expect(requiresPrecondition('content.set:pages')).toBe(false)
    expect(requiresPrecondition('content.set:pages?expectedUpdatedAt=required')).toBe(true)
  })
})
