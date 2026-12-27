import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { objectProperty, parseTs, stringValue, walk } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { Finding, Rule, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { AUDIT_MODULE, AUDIT_RETENTION_KEY } from '../pipelines/features/audit'
import { compareVersions } from './pnpmWorkspace'
import { docsAnchor } from './ruleHelpers'

const RESTORE_CHECKSUM_RULE = 'preset/restore-checksum'
const AUDIT_RETENTION_RULE = 'preset/audit-retention'
const CHECKSUM_FROM = '6.1.0'
const AUDIT_PRUNE_STEP = 'audit.prune'
const CHECKSUMMED_MODULES: Readonly<Record<string, string>> = {
  '@michaelthielemann/kestrel-replication-sqlite': 'a snapshot or WAL segment',
  '@michaelthielemann/kestrel-backup-blobstore': 'a backup',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function literalUses(ctx: RuleContext): Set<string> {
  const source = ctx.readFile(ctx.project.configFile)
  const uses = new Set<string>()
  if (source === undefined) return uses
  walk(parseTs(source), (node) => {
    if (node.type !== 'ObjectExpression') return
    const use = stringValue(objectProperty(node, 'use'))
    if (use !== undefined) uses.add(use)
  })
  return uses
}

function releaseOf(version: string): string | undefined {
  return /^(\d+\.\d+\.\d+)/.exec(version)?.[1]
}

function writtenChecksums(from: string | undefined): boolean {
  const release = from === undefined ? undefined : releaseOf(from)
  return release !== undefined && compareVersions(release, CHECKSUM_FROM) >= 0
}

/**
 * A `replication-sqlite` or `backup-blobstore` entry that `presetModuleConfig()` adds, or that the module list holds
 * in another form than a literal of `kestrel.config.ts`, in a project that comes from before kestrel 6.1.0. Those
 * releases wrote no checksum next to what they upload, and from kestrel 7.0 a restore refuses an object without one,
 * so a start on an empty disk that finds only such objects fails to boot. kestrel's own `storage/restore-checksum`
 * reads only the literal entries of the config file, which a preset project does not have. A run whose `--from` names
 * 6.1.0 or later gets no finding; without it the rule cannot tell and reports.
 */
export const restoreChecksumRule: Rule = {
  id: RESTORE_CHECKSUM_RULE,
  since: '4.0.0',
  check(ctx) {
    if (writtenChecksums(ctx.from)) return []
    const literal = literalUses(ctx)
    const findings: Finding[] = []
    for (const entry of ctx.project.input.config.modules) {
      const stored = CHECKSUMMED_MODULES[entry.use]
      if (stored === undefined || literal.has(entry.use)) continue
      findings.push({
        id: `${RESTORE_CHECKSUM_RULE}:${entry.use}`,
        rule: RESTORE_CHECKSUM_RULE,
        severity: 'warning',
        tier: 'source',
        where: { module: entry.use, file: ctx.project.configFile },
        message: `${entry.use} restores ${stored} only with a checksum from kestrel 7.0, and a project from before kestrel ${CHECKSUM_FROM} wrote none; a start on an empty disk that finds only objects without one fails to boot, and a restore answers 409`,
        suggestion: `with kestrel-ops the update rebuilds the replica; without it, run replication.snapshot and backup.run once after the switch, or move to kestrel ${CHECKSUM_FROM} first when the disk is empty at every start; run check with --from to skip this for a project already on ${CHECKSUM_FROM}`,
        fix: { kind: 'none' },
        docs: docsAnchor('preset-restore-checksum'),
      })
    }
    return findings
  },
}

function setsRetention(entry: {
  config?: unknown
  defaults?: { from: string; values: Record<string, unknown> }
}): boolean {
  const config = effectiveModuleConfig(entry)
  return isRecord(config) && typeof config[AUDIT_RETENTION_KEY] === 'number'
}

function prunePipelines(ctx: RuleContext): string[] {
  return ctx.project.input.pipelines
    .filter((pipeline) =>
      pipelineSteps(pipeline.steps).some(
        (step) => step === AUDIT_PRUNE_STEP || step.startsWith(`${AUDIT_PRUNE_STEP}:`),
      ),
    )
    .map((pipeline) => pipeline.name)
}

/**
 * An `audit-persistence` entry without `retentionDays` that is not a literal of `kestrel.config.ts`, in a project
 * whose own pipeline runs `audit.prune`. The preset wires `pruneAudit` only once `audit: { retentionDays }` is set, so
 * its own entry keeps every audit entry; a pipeline of the project's own, though, answered 400 on kestrel 6 and from
 * kestrel 7.0 deletes every entry older than the module's default of 90 days. kestrel's own `audit/retention-days`
 * reads only the literal entries of the config file.
 */
export const auditRetentionRule: Rule = {
  id: AUDIT_RETENTION_RULE,
  since: '4.0.0',
  check(ctx) {
    const entry = ctx.project.input.config.modules.find((candidate) => candidate.use === AUDIT_MODULE)
    if (entry === undefined || setsRetention(entry) || literalUses(ctx).has(AUDIT_MODULE)) return []
    const pipelines = prunePipelines(ctx)
    if (pipelines.length === 0) return []
    return [
      {
        id: AUDIT_RETENTION_RULE,
        rule: AUDIT_RETENTION_RULE,
        severity: 'warning',
        tier: 'source',
        where: { module: AUDIT_MODULE, file: ctx.project.configFile, pipeline: pipelines[0] },
        message: `${pipelines.map((name) => `"${name}"`).join(', ')} run${pipelines.length === 1 ? 's' : ''} ${AUDIT_PRUNE_STEP} while ${AUDIT_MODULE} sets no retentionDays; from kestrel 7.0 the default is 90 days and the next run deletes every older audit entry`,
        suggestion:
          'set audit: { retentionDays } in the options of presetModuleConfig() to the period your policy names',
        fix: { kind: 'manual' },
        docs: docsAnchor('preset-audit-retention'),
      },
    ]
  },
}
