import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { checkPreset, definePreset } from './index'
import type { CollectionModel, PresetOptions } from './checkPreset'
import { mountedPipelines } from './paths'

const DELIVERY = '@michaelthielemann/kestrel-delivery-static'
const modules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-site-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema' },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const routed = { slug: { type: 'slug', required: true, localized: true }, title: { type: 'text', localized: true } }
const status = { status: { type: 'enum', options: ['draft', 'published'], localized: true } }
const collections = {
  settings: { kind: 'single', fields: { title: { type: 'text', localized: true }, mounts: { type: 'json' } } },
  pages: { kind: 'multi', fields: { ...routed, ...status } },
  blog: { kind: 'multi', mount: true, fields: { ...routed, ...status } },
} satisfies Record<string, CollectionModel>
type Options = PresetOptions<typeof collections, string>
const options: Options = { modules, features: [], collections }

const found = (changes: Partial<Options>) =>
  checkPreset({ ...options, ...changes }).problems.filter(({ code }) => code === 'preset/page-fallback')
const stepsOf = (name: string): string[] =>
  pipelineSteps(definePreset(options).pipelines.find((pipeline) => pipeline.name === name)?.steps ?? [])

describe('the languages of a page in the preset', () => {
  it('composes no step that fills a page from the default language', () => {
    const steps = definePreset(options).pipelines.flatMap((pipeline) => pipelineSteps(pipeline.steps))
    expect(steps.filter((step) => step.startsWith('site.resolve')).length).toBeGreaterThan(4)
    expect(steps.filter((step) => step.includes('fallback'))).toEqual([])
    expect(found({})).toEqual([])
  })

  it('resolves a mounted collection without a workflow by the steps alone', () => {
    const stateless = { blog: { kind: 'multi', mount: true, fields: routed } } satisfies Record<string, CollectionModel>
    expect(mountedPipelines(stateless).resolveBlog).toEqual([
      'authn.identifyUser',
      'authz.require:blog.read',
      'site.resolve:blog',
      'site.resolveLinks:blog',
    ])
    expect(mountedPipelines(stateless, undefined, true).resolveBlog).toContain(
      'site.resolveLinks:blog?prefixPrimary=true',
    )
  })

  it.each(['site.route:pages', 'site.resolve:pages', 'site.resolveLinks:pages'])(
    'refuses an override whose %s asks for the default language',
    (step) => {
      const steps = stepsOf('resolvePage').map((own) => (own.startsWith(`${step}?`) ? `${own}&fallback=true` : own))
      const overrides = { resolvePage: steps }
      const [problem, ...more] = found({ overrides })
      expect(more).toEqual([])
      expect(problem).toMatchObject({ pipeline: 'resolvePage', hint: 'remove fallback=true from the step' })
      expect(problem?.message).toContain(`"resolvePage" runs "${step}?home=home&status=published&fallback=true"`)
      expect(() => definePreset({ ...options, overrides })).toThrow(/preset: "resolvePage" runs/)
    },
  )

  it.each([
    'content.list:blog?fallback=true',
    'content.get:blog?status=published&fallback=true',
    'content.list:pages?status=published&fallback=true',
  ])('refuses an override that reads with %s for visitors, and leaves one behind a login', (step) => {
    const steps = (signIn: string) => [signIn, 'authz.require:blog.read', step]
    const [problem, ...more] = found({ overrides: { listBlog: steps('authn.identifyUser') } })
    expect(more).toEqual([])
    expect(problem).toMatchObject({ pipeline: 'listBlog', hint: 'remove fallback=true from the step' })
    expect(problem?.message).toContain(`"listBlog" runs "${step}", which asks for the values of the default language`)
    expect(found({ overrides: { listBlog: steps('authn.requireUser') } })).toEqual([])
  })

  it('leaves the settings that singlesWithFallback names', () => {
    expect(
      definePreset({ ...options, singlesWithFallback: ['settings'] }).pipelines.flatMap((pipeline) =>
        pipelineSteps(pipeline.steps),
      ),
    ).toContain('content.get:settings?fallback=true')
    expect(found({ singlesWithFallback: ['settings'] })).toEqual([])
  })

  it("refuses a patch of a mounted collection's read, and leaves a step on another collection alone", () => {
    const patch = (step: string): Pick<Options, 'patches'> => ({
      patches: [{ pipeline: 'resolveBlog', steps: [step], at: 'end' }],
    })
    expect(found(patch('site.resolveLinks:blog?status=published&fallback=true'))).toMatchObject([
      { pipeline: 'resolveBlog' },
    ])
    expect(found(patch('site.resolveLinks:settings?home=home&fallback=true'))).toEqual([])
    expect(found(patch('site.resolveLinks:blog?status=published&fallback=false'))).toEqual([])
  })

  it('refuses fallback: true of delivery-static and leaves the one of a data file', () => {
    const configured = (config: Record<string, unknown>) => ({
      modules: [...modules, { use: DELIVERY, config: { types: { pages: {} }, ...config } }],
    })
    expect(found(configured({ fallback: true }))).toMatchObject([
      {
        message: expect.stringContaining(`module "${DELIVERY}" has fallback: true`) as unknown,
        hint: expect.stringContaining('remove fallback') as unknown,
      },
    ])
    expect(found(configured({ fallback: false }))).toEqual([])
    expect(
      found(configured({ data: { collections: { news: { liveWhen: {}, fields: ['title'], fallback: true } } } })),
    ).toEqual([])
  })
})
