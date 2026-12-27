import { describe, expect, it } from 'vitest'
import { checkPreset, definePreset, presetModuleConfig, staticPipelineNames } from './index'
import type { Feature, Preset } from './index'
import { contentModel } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import { mediaReplaceEnabled } from './media-replace'

const MEDIA = '@michaelthielemann/kestrel-media-default'

type ModuleList = { use: string; config?: unknown }[]

function modulesFor(config: Record<string, unknown>, extra: readonly string[] = []): ModuleList {
  return [
    { use: '@michaelthielemann/kestrel-authn-multi' },
    { use: '@michaelthielemann/kestrel-authz-roles' },
    { use: '@michaelthielemann/kestrel-content-default' },
    { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
    { use: MEDIA, config },
    { use: '@michaelthielemann/kestrel-events-inmemory' },
    { use: '@michaelthielemann/kestrel-ratelimit-memory' },
    { use: '@michaelthielemann/kestrel-events-direct' },
    ...extra.map((use) => ({ use })),
  ]
}

function pipelineNames(preset: Preset): string[] {
  return preset.pipelines.map((pipeline) => pipeline.name)
}

const steps = (preset: Preset, name: string): unknown =>
  preset.pipelines.find((pipeline) => pipeline.name === name)?.steps

describe('media replace pipeline', () => {
  it('is composed only when media-default carries replaceOriginals', () => {
    expect(
      pipelineNames(definePreset({ modules: modulesFor({ trashRetentionDays: 30 }), features: [] })),
    ).not.toContain('replaceMedia')
    expect(
      pipelineNames(definePreset({ modules: modulesFor({ replaceOriginals: false }), features: [] })),
    ).not.toContain('replaceMedia')
    const preset = definePreset({ modules: modulesFor({ replaceOriginals: true }), features: [] })
    expect(steps(preset, 'replaceMedia')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:media.write',
      'authz.keepFields:media',
      'media.replace',
      'events.emit:media.replaced',
      'events.relay',
      'authz.fields:media?shape=item',
    ])
  })

  it('routes PUT /media/:id/file to it and to nothing else', () => {
    const withOption = definePreset({ modules: modulesFor({ replaceOriginals: true }), features: [] })
    expect(withOption.triggers.filter((trigger) => trigger.pipeline === 'replaceMedia')).toEqual([
      { http: 'PUT /media/:id/file', pipeline: 'replaceMedia' },
    ])
    const without = definePreset({ modules: modulesFor({}), features: [] })
    expect(without.triggers.some((trigger) => 'http' in trigger && trigger.http === 'PUT /media/:id/file')).toBe(false)
  })

  it('sanitizes an uploaded SVG before it replaces a file, only where the pipeline exists', () => {
    const features: readonly Feature[] = ['sanitizeSvg']
    const sanitize = ['@michaelthielemann/kestrel-sanitize-svg']
    const withOption = definePreset({ modules: modulesFor({ replaceOriginals: true }, sanitize), features })
    expect(steps(withOption, 'replaceMedia')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:media.write',
      'authz.keepFields:media',
      'sanitize.svg',
      'media.replace',
      'events.emit:media.replaced',
      'events.relay',
      'authz.fields:media?shape=item',
    ])
    expect(() => definePreset({ modules: modulesFor({}, sanitize), features })).not.toThrow()
  })

  it('fits a stored framing to the new original inside the replacement, before the event goes out', () => {
    const preset = definePreset({
      modules: modulesFor({ replaceOriginals: true }, ['@michaelthielemann/kestrel-images-default']),
      features: ['images'],
    })
    expect(steps(preset, 'replaceMedia')).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:media.write',
      'authz.keepFields:media',
      'media.replace',
      'images.reframe',
      'events.emit:media.replaced',
      'events.relay',
      'authz.fields:media?shape=item',
    ])
  })

  it('renders images again when media.replaced is emitted', () => {
    const images = ['@michaelthielemann/kestrel-images-default']
    const preset = definePreset({ modules: modulesFor({ replaceOriginals: true }, images), features: ['images'] })
    expect(steps(preset, 'refreshImageVariants')).toEqual(['images.refresh'])
    const subscribed = preset.triggers
      .filter((trigger) => 'event' in trigger && trigger.event === 'media.replaced')
      .map((trigger) => trigger.pipeline)
    expect(subscribed).toEqual(['refreshImageVariants'])
    const without = definePreset({ modules: modulesFor({}, images), features: ['images'] })
    expect(pipelineNames(without)).not.toContain('refreshImageVariants')
  })

  it('reads the option from the module list and writes it from media.replaceOriginals', () => {
    expect(mediaReplaceEnabled(modulesFor({ replaceOriginals: true }))).toBe(true)
    expect(mediaReplaceEnabled(modulesFor({}))).toBe(false)
    expect(mediaReplaceEnabled(undefined)).toBe(false)
    const options = {
      dataDir: '/tmp/x',
      blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/tmp/x/blobs' } },
      model: contentModel,
      features: [] as Feature[],
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: 'x' },
    }
    const configured = presetModuleConfig({ ...options, media: { replaceOriginals: true } })
    expect(configured.find((entry) => entry.use === MEDIA)?.config).toMatchObject({ replaceOriginals: true })
    expect(presetModuleConfig(options).find((entry) => entry.use === MEDIA)?.config ?? {}).not.toHaveProperty(
      'replaceOriginals',
    )
  })

  it('lists replaceMedia and refreshImageVariants among the static pipeline names', () => {
    expect(staticPipelineNames).toContain('replaceMedia')
    expect(staticPipelineNames).toContain('refreshImageVariants')
  })
})

describe('checkPreset: a hand-written module list with replaceOriginals', () => {
  const AUTHZ = '@michaelthielemann/kestrel-authz-roles'
  const QUEUE = '@michaelthielemann/kestrel-events-queue'
  const IMAGES = '@michaelthielemann/kestrel-images-default'
  const FILE_HEADERS = ['headers.cache-control', 'headers.x-content-provenance']
  const withAuthz = (list: ModuleList, config: unknown): ModuleList =>
    list.map((entry) => (entry.use === AUTHZ ? { use: AUTHZ, config } : entry))
  const codes = (list: ModuleList, features: readonly Feature[] = []): string[] =>
    checkPreset({ modules: list, features: [...features], unlimitedLogin: true }).problems.map(
      (problem) => problem.code,
    )
  const authz = (mediaFile: unknown, anonymous: string[] = ['media.read']) => ({
    roles: { admin: ['*'] },
    anonymous,
    anonymousFields: { mediaFile },
  })

  it('reports an anonymous mediaFile grant without headers.etag', () => {
    expect(codes(withAuthz(modulesFor({ replaceOriginals: true }), authz(FILE_HEADERS)))).toContain(
      'preset/replace-etag-grant',
    )
    expect(
      codes(withAuthz(modulesFor({ replaceOriginals: true }), authz([...FILE_HEADERS, 'headers.etag']))),
    ).not.toContain('preset/replace-etag-grant')
  })

  it('leaves the grant alone without the option, without a public media read and without a grant list', () => {
    expect(codes(withAuthz(modulesFor({}), authz(FILE_HEADERS)))).not.toContain('preset/replace-etag-grant')
    expect(codes(withAuthz(modulesFor({ replaceOriginals: true }), authz(FILE_HEADERS, [])))).not.toContain(
      'preset/replace-etag-grant',
    )
    expect(
      codes(withAuthz(modulesFor({ replaceOriginals: true }), { roles: { admin: ['*'] }, anonymous: ['media.read'] })),
    ).not.toContain('preset/replace-etag-grant')
  })

  const queued = (lanes: unknown, replaceOriginals = true): ModuleList => [
    ...modulesFor(replaceOriginals ? { replaceOriginals: true } : {}, [IMAGES]).filter(
      (entry) => entry.use !== '@michaelthielemann/kestrel-events-direct',
    ),
    { use: QUEUE, config: { lanes } },
  ]

  it('reports refreshImageVariants outside the lane of generateImageVariants', () => {
    expect(codes(queued({ variants: ['generateImageVariants'] }), ['images', 'eventsQueue'])).toContain(
      'preset/replace-variants-lane',
    )
    expect(
      codes(queued({ variants: ['generateImageVariants'], other: ['refreshImageVariants'] }), [
        'images',
        'eventsQueue',
      ]),
    ).toContain('preset/replace-variants-lane')
    expect(
      codes(queued({ variants: ['generateImageVariants', 'refreshImageVariants'] }), ['images', 'eventsQueue']),
    ).not.toContain('preset/replace-variants-lane')
  })

  it('does not look at the lanes without the option', () => {
    expect(codes(queued({ variants: ['generateImageVariants'] }, false), ['images', 'eventsQueue'])).not.toContain(
      'preset/replace-variants-lane',
    )
  })

  it('raises the same problem from definePreset', () => {
    expect(() =>
      definePreset({
        modules: queued({ variants: ['generateImageVariants'] }),
        features: ['images', 'eventsQueue'],
        unlimitedLogin: true,
      }),
    ).toThrow(/refreshImageVariants/)
  })
})
