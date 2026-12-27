import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { publicDataRule } from './publicDataRule'

function contextFor(data: Record<string, unknown> | undefined): RuleContext {
  const project: LoadedProject = {
    input: { config: { modules: [], triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: 'kestrel-web',
    configFile: '/fake/kestrel.config.ts',
    moduleFiles: new Map(),
    pipelineFiles: [],
    data,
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

describe('preset/data-public-beyond-grants', () => {
  it('lists what the data files publish beyond the grants, one entry per collection, as information', async () => {
    const presetNotes = [
      { code: 'preset/data-public-beyond-grants', message: 'preset: anyone can read name of "team"' },
      { code: 'preset/hidden-blocks-closed', message: 'preset: something else' },
      { code: 'preset/data-public-beyond-grants', message: 'preset: anyone can read name of "departments"' },
    ]
    const findings = await publicDataRule.check(contextFor({ presetProblems: [], presetNotes }))
    expect(findings.map(({ severity, fix, where, message }) => [severity, fix.kind, where.file, message])).toEqual([
      ['info', 'none', 'shared/data.ts', 'preset: anyone can read name of "team"'],
      ['info', 'none', 'shared/data.ts', 'preset: anyone can read name of "departments"'],
    ])
    expect(new Set(findings.map(({ id }) => id)).size).toBe(2)
  })

  it('says nothing without notes or without loaded preset data', async () => {
    expect(await publicDataRule.check(contextFor({ presetProblems: [] }))).toEqual([])
    expect(await publicDataRule.check(contextFor(undefined))).toEqual([])
  })
})
