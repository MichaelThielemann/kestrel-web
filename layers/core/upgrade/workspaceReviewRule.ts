import { join } from 'node:path'
import type { Finding, SourceRule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { bodyOf, LOCKFILE, lockfileReaches, pnpmProjectKind, topLevelKey, WORKSPACE_FILE } from './pnpmWorkspace'
import { WORKSPACE_ENTRIES } from './workspaceEntries'
import type { WorkspaceEntries } from './workspaceEntries'
import { WORKSPACE_DOCS } from './workspaceEntriesRule'

const RULE = 'deps/workspace-review'

function listsAdvisory(source: string, ghsa: string): boolean {
  const audit = topLevelKey(source, 'auditConfig')
  if (audit === undefined) return false
  if (audit.inline !== '') return audit.text.includes(ghsa)
  const ignore = bodyOf(source, audit).keys.find((key) => key.key === 'ignoreGhsas')
  if (ignore === undefined) return false
  return ignore.inline !== '' ? ignore.text.includes(ghsa) : bodyOf(source, ignore).items.includes(ghsa)
}

function hasOverride(source: string, selector: string): boolean {
  const overrides = topLevelKey(source, 'overrides')
  if (overrides === undefined) return false
  return overrides.inline !== ''
    ? overrides.text.includes(selector)
    : bodyOf(source, overrides).keys.some((key) => key.key === selector)
}

/**
 * Builds the rule that reviews a pnpm project's `pnpm-workspace.yaml` against `entries`: an audit exception it
 * lists is reported once `today` is past the exception's review date, and an override it carries once every version
 * of the package its criterion names, as `pnpm-lock.yaml` resolves it, reaches the criterion's version. Never edits.
 */
export function createWorkspaceReviewRule(
  today: () => Date,
  entries: WorkspaceEntries = WORKSPACE_ENTRIES,
): SourceRule {
  return {
    id: RULE,
    since: '4.0.0',
    needs: 'source',
    check(ctx) {
      if (pnpmProjectKind(ctx) !== 'root') return []
      const file = join(ctx.root, WORKSPACE_FILE)
      const source = ctx.readFile(file)
      if (source === undefined) return []
      const lockfile = ctx.readFile(join(ctx.root, LOCKFILE))
      const day = today().toISOString().slice(0, 10)
      const findings: Finding[] = []
      for (const exception of entries.auditExceptions) {
        if (day <= exception.reviewBy || !listsAdvisory(source, exception.ghsa)) continue
        findings.push({
          id: `${RULE}:${exception.ghsa}`,
          rule: RULE,
          severity: 'warning',
          tier: 'source',
          where: { file },
          message: `auditConfig.ignoreGhsas lists ${exception.ghsa}, whose exception was due for review on ${exception.reviewBy}`,
          suggestion: `check whether a fixed release resolves now or the toolchain no longer pulls the package in, and remove ${exception.ghsa} then; a kestrel-web release that keeps the exception carries a later review date`,
          fix: { kind: 'none' },
          docs: WORKSPACE_DOCS,
        })
      }
      for (const override of entries.overrides) {
        const criterion = override.obsoleteWhen
        if (
          criterion === undefined ||
          !hasOverride(source, override.selector) ||
          !lockfileReaches(lockfile, criterion.package, criterion.version)
        )
          continue
        findings.push({
          id: `${RULE}:${override.selector}`,
          rule: RULE,
          severity: 'info',
          tier: 'source',
          where: { file },
          message: `the override '${override.selector}' is no longer needed: every ${criterion.package} the lockfile resolves is ${criterion.version} or later`,
          suggestion: `remove '${override.selector}' from overrides in ${WORKSPACE_FILE}, then run pnpm install`,
          fix: { kind: 'none' },
          docs: WORKSPACE_DOCS,
        })
      }
      return findings
    },
  }
}

/** {@link createWorkspaceReviewRule} against the current date. */
export const workspaceReviewRule: SourceRule = createWorkspaceReviewRule(() => new Date())
