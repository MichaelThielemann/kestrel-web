import { describe, expect, it } from 'vitest'
import { definePreset, staticPipelineNames } from './index'
import type { Preset } from './index'
import { mediaStripEnabled } from './media-strip'

const MEDIA = '@michaelthielemann/kestrel-media-default'

type ModuleList = { use: string; config?: unknown }[]

function modulesFor(config: Record<string, unknown> | undefined, withMedia = true): ModuleList {
  return [
    { use: '@michaelthielemann/kestrel-authn-multi' },
    { use: '@michaelthielemann/kestrel-authz-roles' },
    { use: '@michaelthielemann/kestrel-content-default' },
    { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
    ...(withMedia ? [{ use: MEDIA, ...(config === undefined ? {} : { config }) }] : []),
    { use: '@michaelthielemann/kestrel-events-inmemory' },
    { use: '@michaelthielemann/kestrel-ratelimit-memory' },
    { use: '@michaelthielemann/kestrel-events-direct' },
  ]
}

const names = (preset: Preset): string[] => preset.pipelines.map((pipeline) => pipeline.name)
const steps = (preset: Preset, name: string): unknown =>
  preset.pipelines.find((pipeline) => pipeline.name === name)?.steps

describe('media strip pipeline', () => {
  it('is composed while media-default strips metadata, which it does unless told not to', () => {
    expect(names(definePreset({ modules: modulesFor(undefined), features: [] }))).toContain('stripStoredMedia')
    expect(names(definePreset({ modules: modulesFor({ stripImageMetadata: true }), features: [] }))).toContain(
      'stripStoredMedia',
    )
  })

  it('is left out with stripImageMetadata off, and without a media module', () => {
    expect(names(definePreset({ modules: modulesFor({ stripImageMetadata: false }), features: [] }))).not.toContain(
      'stripStoredMedia',
    )
    expect(names(definePreset({ modules: modulesFor(undefined, false), features: [] }))).not.toContain(
      'stripStoredMedia',
    )
  })

  it('is guarded by the media management permission, runs the step and announces the changed originals', () => {
    const preset = definePreset({ modules: modulesFor(undefined), features: [] })
    expect(steps(preset, 'stripStoredMedia')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:media.manage',
      'media.stripStored',
      'events.emit:media.updated',
      'events.relay',
    ])
  })

  it('routes POST /admin/media/strip-stored to it and to nothing else', () => {
    const preset = definePreset({ modules: modulesFor(undefined), features: [] })
    expect(preset.triggers.filter((trigger) => trigger.pipeline === 'stripStoredMedia')).toEqual([
      { http: 'POST /admin/media/strip-stored', pipeline: 'stripStoredMedia' },
    ])
    const without = definePreset({ modules: modulesFor({ stripImageMetadata: false }), features: [] })
    expect(
      without.triggers.some((trigger) => 'http' in trigger && trigger.http === 'POST /admin/media/strip-stored'),
    ).toBe(false)
  })

  it('names the pipeline among the static pipelines a preset may override', () => {
    expect(staticPipelineNames).toContain('stripStoredMedia')
  })

  it('reads the switch from the module config', () => {
    expect(mediaStripEnabled(undefined)).toBe(false)
    expect(mediaStripEnabled(modulesFor({ stripImageMetadata: false }))).toBe(false)
    expect(mediaStripEnabled(modulesFor({}))).toBe(true)
  })
})
