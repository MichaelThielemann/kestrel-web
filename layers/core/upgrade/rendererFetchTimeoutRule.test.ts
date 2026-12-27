import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { rendererFetchTimeoutRule } from './rendererFetchTimeoutRule'

const DELIVERY_STATIC = '@michaelthielemann/kestrel-delivery-static'
const RENDERER = '@michaelthielemann/kestrel-renderer-nuxt'

function contextFor(modules: { use: string; config?: unknown }[]): RuleContext {
  const project: LoadedProject = {
    input: { config: { modules, triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: 'kestrel-web',
    configFile: '/fake/kestrel.config.ts',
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

function delivery(renderTimeoutSeconds?: number): { use: string; config: unknown } {
  return {
    use: DELIVERY_STATIC,
    config: {
      dependencies:
        renderTimeoutSeconds === undefined ? { render: 'background' } : { render: 'background', renderTimeoutSeconds },
    },
  }
}

describe('rendererFetchTimeoutRule', () => {
  it('warns when renderTimeoutSeconds reaches the default fetch deadline and the renderer sets none, suggesting five seconds more', async () => {
    const findings = await rendererFetchTimeoutRule.check(contextFor([delivery(120), { use: RENDERER, config: {} }]))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/renderer-fetch-timeout',
      severity: 'warning',
      fix: { kind: 'manual' },
    })
    expect(findings[0]?.message).toContain('waits 120 s')
    expect(findings[0]?.suggestion).toContain('fetchTimeoutMs: 125000')
  })

  it('warns at 65 seconds, where both deadlines fall together', async () => {
    expect(await rendererFetchTimeoutRule.check(contextFor([delivery(65), { use: RENDERER }]))).toHaveLength(1)
  })

  it('is silent below the default deadline, without renderTimeoutSeconds, or when the renderer sets fetchTimeoutMs', async () => {
    expect(await rendererFetchTimeoutRule.check(contextFor([delivery(64), { use: RENDERER, config: {} }]))).toEqual([])
    expect(await rendererFetchTimeoutRule.check(contextFor([delivery(), { use: RENDERER, config: {} }]))).toEqual([])
    expect(
      await rendererFetchTimeoutRule.check(
        contextFor([delivery(120), { use: RENDERER, config: { fetchTimeoutMs: 30_000 } }]),
      ),
    ).toEqual([])
  })

  it('is silent without the renderer', async () => {
    expect(await rendererFetchTimeoutRule.check(contextFor([delivery(120)]))).toEqual([])
  })
})
