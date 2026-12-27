import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { presetModuleConfig } from '../pipelines/config'
import { layerBootInput } from '../server/utils/boot-input'
import { robotsPolicyRule } from './robotsPolicyRule'
import { layerRules } from './rules'

const FILE = '/fake/kestrel.config.ts'
const DELIVERY = '@michaelthielemann/kestrel-delivery-static'

type Entry = { use: string; config?: unknown; defaults?: { from: string; values: Record<string, unknown> } }

function contextFor(modules: Entry[]): RuleContext {
  const input = layerBootInput({
    config: { modules, triggers: [], http: null },
    modules: {},
    pipelines: [],
    bundledSchemas: { mode: 'none', schemas: {} },
  })
  const project: LoadedProject = {
    input,
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
  }
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: () => undefined,
    answers: new Map(),
  }
}

function presetModules(
  options: {
    robots?: { policy?: 'allow' | 'disallow'; extra?: string[] } | false
    overrides?: Record<string, Record<string, unknown>>
  } = {},
): Entry[] {
  return presetModuleConfig({
    dataDir: '/srv/data',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/data/blobs' } },
    model: { types: {} },
    features: ['delivery', 'sanitizeSvg'],
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    ...options,
  })
}

describe('preset/robots-policy', () => {
  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(robotsPolicyRule)
  })

  it('warns about a hand-written delivery-static entry without a robots policy', async () => {
    for (const entry of [
      { use: DELIVERY, config: { types: {} } },
      { use: DELIVERY, config: { types: {}, robots: {} } },
      { use: DELIVERY, config: { types: {}, robots: { extra: ['Disallow: /preview/'] } } },
    ]) {
      const findings = await robotsPolicyRule.check(contextFor([entry]))
      expect(findings).toHaveLength(1)
      expect(findings[0]).toMatchObject({
        rule: 'preset/robots-policy',
        severity: 'warning',
        fix: { kind: 'manual' },
        where: { module: DELIVERY, file: FILE },
      })
    }
  })

  it('warns about a preset entry whose robots override carries no policy, which leaves KESTREL_ROBOTS_POLICY unread', async () => {
    const modules = presetModules({ overrides: { [DELIVERY]: { robots: { extra: ['Disallow: /preview/'] } } } })
    expect(await robotsPolicyRule.check(contextFor(modules))).toHaveLength(1)
  })

  it('finds nothing for an entry with a policy, with robots off, or built by the preset without that override', async () => {
    expect(
      await robotsPolicyRule.check(
        contextFor([{ use: DELIVERY, config: { types: {}, robots: { policy: 'disallow' } } }]),
      ),
    ).toEqual([])
    expect(await robotsPolicyRule.check(contextFor([{ use: DELIVERY, config: { types: {}, robots: false } }]))).toEqual(
      [],
    )
    expect(await robotsPolicyRule.check(contextFor(presetModules()))).toEqual([])
    expect(await robotsPolicyRule.check(contextFor(presetModules({ robots: { policy: 'allow' } })))).toEqual([])
    expect(
      await robotsPolicyRule.check(contextFor(presetModules({ robots: { extra: ['Disallow: /preview/'] } }))),
    ).toEqual([])
    expect(await robotsPolicyRule.check(contextFor(presetModules({ robots: false })))).toEqual([])
    expect(
      await robotsPolicyRule.check(
        contextFor(presetModules({ overrides: { [DELIVERY]: { robots: { policy: 'disallow' } } } })),
      ),
    ).toEqual([])
    expect(await robotsPolicyRule.check(contextFor([]))).toEqual([])
  })
})
