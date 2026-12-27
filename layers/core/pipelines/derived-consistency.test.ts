import { describe, expect, it } from 'vitest'
import { checkPreset } from './index'
import type { PresetOptions } from './index'

const MEDIA = '@michaelthielemann/kestrel-media-default'
const IMAGES = '@michaelthielemann/kestrel-images-default'
const CONTENT = '@michaelthielemann/kestrel-content-default'
const SITE = '@michaelthielemann/kestrel-site-default'

const base = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: { 'pages.body': 'x' } } },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

function run(modules: PresetOptions['modules']) {
  return checkPreset({
    modules: [...base, ...modules],
    features: [],
    unlimitedLogin: true,
    collections: { pages: { kind: 'multi', fields: { slug: { type: 'slug' }, status: {} } } },
  })
}

const codes = (problems: readonly { code: string }[]) => problems.map((problem) => problem.code)

describe('media-default maxPixels against images-default limitInputPixels', () => {
  it('reports a maxPixels above the limit images-default decodes', () => {
    const { problems } = run([
      { use: MEDIA, config: { maxPixels: 80_000_000 } },
      { use: IMAGES, config: { limitInputPixels: 50_000_000 } },
    ])
    expect(codes(problems)).toContain('preset/pixel-limit-differs')
  })

  it('accepts equal limits and a stricter maxPixels', () => {
    expect(codes(run([{ use: MEDIA, config: { maxPixels: 52_000_000 } }, { use: IMAGES }]).problems)).not.toContain(
      'preset/pixel-limit-differs',
    )
    expect(codes(run([{ use: MEDIA, config: { maxPixels: 10_000_000 } }, { use: IMAGES }]).problems)).not.toContain(
      'preset/pixel-limit-differs',
    )
  })

  it('compares with the default limit when images-default names none', () => {
    expect(codes(run([{ use: MEDIA, config: { maxPixels: 60_000_000 } }, { use: IMAGES }]).problems)).toContain(
      'preset/pixel-limit-differs',
    )
  })

  it('warns when images-default runs and maxPixels is not set', () => {
    expect(codes(run([{ use: MEDIA }, { use: IMAGES }]).warnings)).toContain('preset/pixel-limit-unset')
  })

  it('stays silent without images-default', () => {
    const result = run([{ use: MEDIA, config: { maxPixels: 80_000_000 } }])
    expect(
      [...codes(result.problems), ...codes(result.warnings)].filter((code) => code.startsWith('preset/pixel-limit')),
    ).toEqual([])
  })
})

describe('content-default liveWhen against the site-default routes', () => {
  const site = { use: SITE, config: { routes: { pages: { home: 'home', liveWhen: { status: 'published' } } } } }

  it('reports a type whose conditions differ', () => {
    const { problems } = run([{ use: CONTENT, config: { liveWhen: { pages: { status: 'live' } } } }, site])
    expect(codes(problems)).toContain('preset/live-when-differs')
  })

  it('accepts equal conditions', () => {
    const result = run([{ use: CONTENT, config: { liveWhen: { pages: { status: 'published' } } } }, site])
    expect(
      [...codes(result.problems), ...codes(result.warnings)].filter((code) => code.startsWith('preset/live-when')),
    ).toEqual([])
  })

  it('treats a scalar, eq and a one-value in as the same condition', () => {
    const eq = run([{ use: CONTENT, config: { liveWhen: { pages: { status: { eq: 'published' } } } } }, site])
    const single = run([{ use: CONTENT, config: { liveWhen: { pages: { status: { in: ['published'] } } } } }, site])
    for (const result of [eq, single]) expect(codes(result.problems)).not.toContain('preset/live-when-differs')
  })

  it('warns when content-default has no condition for a routed type', () => {
    expect(codes(run([{ use: CONTENT }, site]).warnings)).toContain('preset/live-when-unset')
  })
})
