import { describe, expect, it } from 'vitest'
import { definePipeline, type PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { presetModuleConfig } from '../pipelines/config'
import type { Feature } from '../pipelines'
import { layerBootInput } from '../server/utils/boot-input'
import { auditRetentionRule, restoreChecksumRule } from './presetStorageRules'
import { layerRules } from './rules'

const FILE = '/fake/kestrel.config.ts'
const AUDIT = '@michaelthielemann/kestrel-audit-persistence'
const REPLICATION = '@michaelthielemann/kestrel-replication-sqlite'
const BACKUP = '@michaelthielemann/kestrel-backup-blobstore'
const PRESET_CONFIG =
  'import { presetModuleConfig } from "@michaelthielemann/kestrel-web/pipelines";\nexport default { modules: presetModuleConfig({}) };\n'

type Entry = { use: string; config?: unknown; defaults?: { from: string; values: Record<string, unknown> } }

function contextFor(
  modules: Entry[],
  options: { from?: string; source?: string; pipelines?: PipelineDefinition[] } = {},
): RuleContext {
  const input = layerBootInput({
    config: { modules, triggers: [], http: null },
    modules: {},
    pipelines: options.pipelines ?? [],
    bundledSchemas: { mode: 'none', schemas: {} },
  })
  const project: LoadedProject = {
    input,
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
  }
  const source = options.source ?? PRESET_CONFIG
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: (file) => (file === FILE ? source : undefined),
    answers: new Map(),
    ...(options.from === undefined ? {} : { from: options.from }),
  }
}

function presetModules(features: Feature[], options: { audit?: { retentionDays?: number } } = {}): Entry[] {
  return presetModuleConfig({
    dataDir: '/srv/data',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/data/blobs' } },
    model: { types: {} },
    features,
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    ...options,
  })
}

describe('preset/restore-checksum', () => {
  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(restoreChecksumRule)
  })

  it('warns about the replication module the preset adds when the project may come from before kestrel 6.1.0', async () => {
    for (const from of [undefined, '6.0.1', '5.8.1']) {
      const findings = await restoreChecksumRule.check(
        contextFor(presetModules(['replication']), from === undefined ? {} : { from }),
      )
      expect(findings).toHaveLength(1)
      expect(findings[0]).toMatchObject({
        rule: 'preset/restore-checksum',
        severity: 'warning',
        fix: { kind: 'none' },
        where: { module: REPLICATION, file: FILE },
      })
      expect(findings[0]?.message).toContain('6.1.0')
    }
  })

  it('finds nothing for a project from kestrel 6.1.0 on, a prerelease of a later one included', async () => {
    for (const from of ['6.1.0', '6.2.3', '7.0.0-rc.1'])
      expect(await restoreChecksumRule.check(contextFor(presetModules(['replication']), { from }))).toEqual([])
  })

  it("warns about a backup module that kestrel.config.ts does not write as a literal, and leaves a literal one to kestrel's own rule", async () => {
    const modules = [...presetModules([]), { use: BACKUP, config: { source: '/srv/data/snapshot.db' } }]
    expect((await restoreChecksumRule.check(contextFor(modules))).map((finding) => finding.where.module)).toEqual([
      BACKUP,
    ])
    const literal = `export default { modules: [...presetModuleConfig({}), { use: "${BACKUP}", config: { source: "/srv/data/snapshot.db" } }] };\n`
    expect(await restoreChecksumRule.check(contextFor(modules, { source: literal }))).toEqual([])
  })

  it('finds nothing without the replication feature or a backup module', async () => {
    expect(await restoreChecksumRule.check(contextFor(presetModules(['audit'])))).toEqual([])
  })
})

describe('preset/audit-retention', () => {
  const ownPrune = definePipeline({ name: 'pruneAuditWeekly', steps: ['audit.prune'] })

  it("is part of the layer's rules", () => {
    expect(layerRules).toContain(auditRetentionRule)
  })

  it("warns about a pipeline of the project's own that runs audit.prune while the preset's entry sets no retentionDays", async () => {
    const findings = await auditRetentionRule.check(contextFor(presetModules(['audit']), { pipelines: [ownPrune] }))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/audit-retention',
      severity: 'warning',
      fix: { kind: 'manual' },
      where: { module: AUDIT, pipeline: 'pruneAuditWeekly' },
    })
    expect(findings[0]?.message).toContain('90 days')
  })

  it('finds audit.prune inside an atomic group too', async () => {
    const grouped = definePipeline({ name: 'pruneGrouped', steps: [{ atomic: ['audit.prune'] }] })
    expect(await auditRetentionRule.check(contextFor(presetModules(['audit']), { pipelines: [grouped] }))).toHaveLength(
      1,
    )
  })

  it('finds nothing when retentionDays is set, when no pipeline prunes, or when kestrel.config.ts writes the entry itself', async () => {
    expect(
      await auditRetentionRule.check(
        contextFor(presetModules(['audit'], { audit: { retentionDays: 365 } }), { pipelines: [ownPrune] }),
      ),
    ).toEqual([])
    expect(await auditRetentionRule.check(contextFor(presetModules(['audit'])))).toEqual([])
    const literal = `export default { modules: [{ use: "${AUDIT}", config: {} }] };\n`
    expect(
      await auditRetentionRule.check(
        contextFor([{ use: AUDIT, config: {} }], { source: literal, pipelines: [ownPrune] }),
      ),
    ).toEqual([])
    expect(await auditRetentionRule.check(contextFor(presetModules([]), { pipelines: [ownPrune] }))).toEqual([])
  })
})
