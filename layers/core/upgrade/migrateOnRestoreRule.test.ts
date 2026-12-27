import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { migrateOnRestoreRule } from './migrateOnRestoreRule'
import { layerRules } from './rules'

const FILE = '/fake/kestrel.config.ts'

function contextFor(
  pipelines: Record<string, string[]>,
  presetOptions: Record<string, unknown> | undefined,
): RuleContext {
  const project: LoadedProject = {
    input: {
      config: { modules: [], triggers: [], http: null },
      modules: {},
      pipelines: Object.entries(pipelines).map(([name, steps]) => ({ name, steps })),
    },
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
    ...(presetOptions === undefined ? {} : { data: { presetProblems: [], presetOptions } }),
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

const WITH_MIGRATION = {
  restorePageRevision: ['revisions.restore:pages', 'migrations.upgrade:pages', 'content.update:pages'],
}

describe('preset/migrate-on-restore', () => {
  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(migrateOnRestoreRule)
  })

  it('names the restore pipelines that run a migration while the option is unset, as information', async () => {
    const findings = await migrateOnRestoreRule.check(
      contextFor(
        { ...WITH_MIGRATION, restoreBlogRevision: ['revisions.restore:blog', 'migrations.upgrade:blog'] },
        { modules: [], features: [] },
      ),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ rule: 'preset/migrate-on-restore', severity: 'info', fix: { kind: 'none' } })
    expect(findings[0]?.message).toContain('"restorePageRevision", "restoreBlogRevision"')
    expect(findings[0]?.message).toContain('MIGRATION_FAILED')
  })

  it('says nothing when the option is set either way', async () => {
    for (const migrateOnRestore of [true, false])
      expect(
        await migrateOnRestoreRule.check(contextFor(WITH_MIGRATION, { modules: [], features: [], migrateOnRestore })),
      ).toEqual([])
  })

  it('says nothing for a restore without a migration step, another pipeline, or a project without preset data', async () => {
    expect(
      await migrateOnRestoreRule.check(
        contextFor({ restorePageRevision: ['revisions.restore:pages'] }, { modules: [], features: [] }),
      ),
    ).toEqual([])
    expect(
      await migrateOnRestoreRule.check(
        contextFor({ updatePage: ['migrations.upgrade:pages'] }, { modules: [], features: [] }),
      ),
    ).toEqual([])
    expect(await migrateOnRestoreRule.check(contextFor(WITH_MIGRATION, undefined))).toEqual([])
  })
})
