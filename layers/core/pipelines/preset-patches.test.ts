import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { describe, expect, it } from 'vitest'
import { checkPreset, definePreset } from './index'
import type { PresetOptions } from './index'

function options(raw: unknown): PresetOptions {
  return boundaryCast<PresetOptions>(raw, 'json')
}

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
const base = { modules: baseModules, features: [] }

function stepsOf(testOptions: PresetOptions, name: string): unknown {
  return checkPreset(testOptions).preset.pipelines.find((pipeline) => pipeline.name === name)?.steps
}

describe('preset patches', () => {
  it('inserts steps after an anchor without replacing the composed list', () => {
    const composed = stepsOf(options(base), 'updateUser')
    const patched = stepsOf(
      options({
        ...base,
        patches: [
          {
            pipeline: 'updateUser',
            steps: ['authn.requireRecentAuth:120'],
            at: 'after',
            anchor: 'authz.require:users.manage',
          },
        ],
      }),
      'updateUser',
    )
    expect(patched).toEqual([
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:users.manage',
      'authz.keepFields:users',
      'authn.requireRecentAuth:120',
      'authn.requireRecentAuth:300',
      'authz.validateRoles:roles',
      { atomic: ['authn.updateUser'] },
      'events.emit:user.updated',
      'events.relay',
      'authz.fields:users?shape=item',
    ])
    expect(composed).toContain('authz.require:users.manage')
  })

  it('inserts at the start, before an anchor and into an atomic group', () => {
    const patched = stepsOf(
      options({
        ...base,
        patches: [
          { pipeline: 'deletePage', steps: ['authn.requireRecentAuth:90'], at: 'start' },
          {
            pipeline: 'deletePage',
            steps: ['authz.require:pages.manage'],
            at: 'before',
            anchor: 'authz.require:pages.delete',
          },
          { pipeline: 'deletePage', steps: ['references.check:pages'], at: 'before', anchor: 'site.indexPath:pages' },
        ],
      }),
      'deletePage',
    )
    expect(patched).toEqual([
      'authn.requireRecentAuth:90',
      'authn.requireUser',
      'authz.requireRole',
      'authz.require:pages.manage',
      'authz.require:pages.delete',
      {
        atomic: [
          'content.expect:pages?optional',
          'content.remove:pages',
          'references.check:pages',
          'site.indexPath:pages',
        ],
      },
      'site.announcePaths',
      'events.emit:page.deleted',
      'events.relay',
    ])
  })

  it("applies several patches in the order given, so a later one may anchor on an earlier one's step", () => {
    const patched = stepsOf(
      options({
        ...base,
        patches: [
          {
            pipeline: 'updateUser',
            steps: ['authn.requireRecentAuth:120'],
            at: 'after',
            anchor: 'authz.require:users.manage',
          },
          {
            pipeline: 'updateUser',
            steps: ['authn.requireRecentAuth:60'],
            at: 'after',
            anchor: 'authn.requireRecentAuth:120',
          },
        ],
      }),
      'updateUser',
    )
    expect(patched).toEqual(expect.arrayContaining(['authn.requireRecentAuth:120', 'authn.requireRecentAuth:60']))
    expect(Array.isArray(patched) && patched.indexOf('authn.requireRecentAuth:60')).toBe(
      Array.isArray(patched) ? patched.indexOf('authn.requireRecentAuth:120') + 1 : -1,
    )
  })

  it('composes without a finding for a valid patch and is the same as no patch when the list is empty', () => {
    const patched = checkPreset(
      options({ ...base, patches: [{ pipeline: 'updateUser', steps: ['authn.requireRecentAuth:120'], at: 'end' }] }),
    )
    expect(patched.problems).toEqual([])
    expect(patched.warnings).toEqual([])
    expect(checkPreset(options({ ...base, patches: [] })).preset).toEqual(checkPreset(options(base)).preset)
  })

  it.each([
    [
      'an unknown pipeline',
      { pipeline: 'noSuchPipeline', steps: ['authn.requireUser'], at: 'start' },
      'patches unknown pipeline "noSuchPipeline"',
    ],
    [
      'a missing anchor',
      { pipeline: 'updateUser', steps: ['authn.requireRecentAuth:5'], at: 'after', anchor: 'no.such' },
      'anchor "no.such" not found',
    ],
    [
      'a step the pipeline already has',
      { pipeline: 'updateUser', steps: ['authz.require:users.manage'], at: 'end' },
      'step "authz.require:users.manage" already present',
    ],
  ])('reports %s as a problem and still composes the pipeline unpatched', (_name, patch, text) => {
    const testOptions = options({ ...base, patches: [patch] })
    const { problems, preset } = checkPreset(testOptions)
    expect(problems.map((problem) => problem.code)).toEqual(['preset/patch'])
    expect(problems[0]?.message).toContain(text)
    expect(preset.pipelines.find((pipeline) => pipeline.name === 'updateUser')?.steps).toEqual(
      stepsOf(options(base), 'updateUser'),
    )
    expect(() => definePreset(testOptions)).toThrow(text)
  })

  it('is overwritten by an override, which keeps reporting the guard step a patch added when the override drops it', () => {
    const testOptions = options({
      ...base,
      patches: [
        {
          pipeline: 'updateUser',
          steps: ['authn.requireRecentAuth:120'],
          at: 'after',
          anchor: 'authz.require:users.manage',
        },
      ],
      overrides: {
        updateUser: [
          'authn.requireUser',
          'authz.requireRole',
          'authz.require:users.manage',
          'authn.requireRecentAuth:300',
          'authz.validateRoles:roles',
          { atomic: ['authn.updateUser'] },
          'events.emit:user.updated',
          'events.relay',
        ],
      },
    })
    const { problems, warnings } = checkPreset(testOptions)
    const guards = problems.filter((problem) => problem.code === 'preset/override-drops-guard')
    expect(guards.map((problem) => problem.message)).toEqual([
      expect.stringContaining('drops guard step "authn.requireRecentAuth:120"'),
    ])
    expect(warnings.map((warning) => warning.code)).toEqual(['preset/patch-replaced'])
    expect(warnings[0]?.pipeline).toBe('updateUser')
  })

  it('warns that a patch of an excluded pipeline has no effect', () => {
    const { warnings } = checkPreset(
      options({
        ...base,
        exclude: ['updateUser'],
        patches: [{ pipeline: 'updateUser', steps: ['authn.requireRecentAuth:120'], at: 'end' }],
      }),
    )
    expect(warnings.map((warning) => warning.code)).toContain('preset/patch-replaced')
  })

  it('lets a patch name a guard step the override replaces on purpose through dropGuards', () => {
    const { problems } = checkPreset(
      options({
        ...base,
        patches: [{ pipeline: 'updateUser', steps: ['authn.requireRecentAuth:120'], at: 'end' }],
        overrides: {
          updateUser: [
            'authn.requireUser',
            'authz.requireRole',
            'authz.require:users.manage',
            'authn.requireRecentAuth:300',
            'authz.validateRoles:roles',
            { atomic: ['authn.updateUser'] },
            'events.emit:user.updated',
            'events.relay',
          ],
        },
        dropGuards: { updateUser: { 'authn.requireRecentAuth:120': 'authn.requireRecentAuth:300' } },
      }),
    )
    expect(problems.filter((problem) => problem.code === 'preset/override-drops-guard')).toEqual([])
  })
})
