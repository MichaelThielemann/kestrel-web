import { join } from 'node:path'
import type { Edit, Finding, SourceRule } from '@michaelthielemann/kestrel-upgrade/plugin'
import {
  bodyOf,
  compareVersions,
  indentedDocument,
  LOCKFILE,
  lockfileReaches,
  pnpmProjectKind,
  topLevelKey,
  WORKSPACE_FILE,
} from './pnpmWorkspace'
import type { YamlKey } from './pnpmWorkspace'
import { docsAnchor, packageJsonPath } from './ruleHelpers'
import { WORKSPACE_ENTRIES } from './workspaceEntries'
import type { WorkspaceEntries, WorkspaceOverride } from './workspaceEntries'

const ENTRIES_RULE = 'deps/workspace-entries'
const NUXT_RULE = 'deps/nuxt-floor'
export const WORKSPACE_DOCS = docsAnchor('entries-a-new-project-has-in-pnpm-workspaceyaml')

/** What a project's `pnpm-workspace.yaml` lacks of the template's entries, and the edits that add them; `edits` is `undefined` when a flow-style key keeps them from being merged. */
export interface WorkspacePlan {
  missing: string[]
  edits: Edit[] | undefined
}

function overrideLine(override: WorkspaceOverride): string {
  return `'${override.selector}': ${override.range}`
}

function auditBlock(ghsas: readonly string[], indent: string): string {
  return `auditConfig:\n${indent}ignoreGhsas:\n${ghsas.map((ghsa) => `${indent}${indent}- ${ghsa}\n`).join('')}`
}

function overridesBlock(overrides: readonly WorkspaceOverride[], indent: string): string {
  return `overrides:\n${overrides.map((override) => `${indent}${overrideLine(override)}\n`).join('')}`
}

/** The entries this project needs: every override whose criterion the lockfile does not meet yet, and every audit exception. */
export function neededEntries(
  entries: WorkspaceEntries,
  lockfile: string | undefined,
): { overrides: WorkspaceOverride[]; ghsas: string[] } {
  const overrides = entries.overrides.filter(
    (override) =>
      override.obsoleteWhen === undefined ||
      !lockfileReaches(lockfile, override.obsoleteWhen.package, override.obsoleteWhen.version),
  )
  return { overrides, ghsas: entries.auditExceptions.map((exception) => exception.ghsa) }
}

function isFlow(key: YamlKey): boolean {
  return key.inline !== ''
}

/**
 * Merges the template's `overrides` and `auditConfig.ignoreGhsas` entries into a project's `pnpm-workspace.yaml`
 * without a YAML parser: a missing key is appended, a block-style key gets the missing lines after its last entry,
 * and a value the project already set is left alone. A key written in flow style (`overrides: { ... }`) is not
 * merged; its entries count as present when their text appears in it, and so does every entry of a document whose
 * mapping is indented as a whole. Inserted lines use the file's own line ending; a leading byte order mark stays.
 */
export function workspacePlan(
  file: string,
  source: string | undefined,
  needed: { overrides: readonly WorkspaceOverride[]; ghsas: readonly string[] },
): WorkspacePlan {
  if (source === undefined) {
    const missing = [
      ...needed.ghsas.map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`),
      ...needed.overrides.map((override) => `overrides ${overrideLine(override)}`),
    ]
    if (missing.length === 0) return { missing, edits: [] }
    const blocks = [
      needed.ghsas.length > 0 ? auditBlock(needed.ghsas, '  ') : '',
      needed.overrides.length > 0 ? overridesBlock(needed.overrides, '  ') : '',
    ].filter((block) => block !== '')
    return { missing, edits: [{ file, start: 0, end: 0, text: blocks.join('\n'), create: true }] }
  }
  if (indentedDocument(source)) {
    const missing = [
      ...needed.ghsas.filter((ghsa) => !source.includes(ghsa)).map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`),
      ...needed.overrides
        .filter((override) => !source.includes(override.selector))
        .map((override) => `overrides ${overrideLine(override)}`),
    ]
    return { missing, edits: missing.length === 0 ? [] : undefined }
  }
  const missing: string[] = []
  const inserts: Array<{ at: number; text: string }> = []
  const appends: string[] = []
  let flow = false

  const audit = topLevelKey(source, 'auditConfig')
  if (needed.ghsas.length > 0) {
    if (audit === undefined) {
      missing.push(...needed.ghsas.map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`))
      appends.push(auditBlock(needed.ghsas, '  '))
    } else if (isFlow(audit)) {
      const absent = needed.ghsas.filter((ghsa) => !audit.text.includes(ghsa))
      missing.push(...absent.map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`))
      if (absent.length > 0) flow = true
    } else {
      const auditBody = bodyOf(source, audit)
      const indent = auditBody.indent ?? '  '
      const ignore = auditBody.keys.find((key) => key.key === 'ignoreGhsas')
      if (ignore === undefined) {
        missing.push(...needed.ghsas.map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`))
        inserts.push({
          at: audit.end,
          text: `${indent}ignoreGhsas:\n${needed.ghsas.map((ghsa) => `${indent}${indent}- ${ghsa}\n`).join('')}`,
        })
      } else if (isFlow(ignore)) {
        const absent = needed.ghsas.filter((ghsa) => !ignore.text.includes(ghsa))
        missing.push(...absent.map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`))
        if (absent.length > 0) flow = true
      } else {
        const listed = bodyOf(source, ignore)
        const absent = needed.ghsas.filter((ghsa) => !listed.items.includes(ghsa))
        missing.push(...absent.map((ghsa) => `auditConfig.ignoreGhsas ${ghsa}`))
        const itemIndent = listed.indent ?? `${indent}${indent}`
        if (absent.length > 0)
          inserts.push({ at: ignore.end, text: absent.map((ghsa) => `${itemIndent}- ${ghsa}\n`).join('') })
      }
    }
  }

  const overrides = topLevelKey(source, 'overrides')
  if (needed.overrides.length > 0) {
    if (overrides === undefined) {
      missing.push(...needed.overrides.map((override) => `overrides ${overrideLine(override)}`))
      appends.push(overridesBlock(needed.overrides, '  '))
    } else if (isFlow(overrides)) {
      const absent = needed.overrides.filter((override) => !overrides.text.includes(override.selector))
      missing.push(...absent.map((override) => `overrides ${overrideLine(override)}`))
      if (absent.length > 0) flow = true
    } else {
      const present = bodyOf(source, overrides)
      const absent = needed.overrides.filter((override) => !present.keys.some((key) => key.key === override.selector))
      missing.push(...absent.map((override) => `overrides ${overrideLine(override)}`))
      const indent = present.indent ?? '  '
      if (absent.length > 0)
        inserts.push({
          at: overrides.end,
          text: absent.map((override) => `${indent}${overrideLine(override)}\n`).join(''),
        })
    }
  }

  if (flow) return { missing, edits: undefined }
  const eol = source.length > 0 && !source.endsWith('\n') ? '\n' : ''
  const byOffset = new Map<number, string>()
  for (const insert of inserts) {
    const prefix = insert.at === source.length ? eol : ''
    byOffset.set(insert.at, (byOffset.get(insert.at) ?? prefix) + insert.text)
  }
  if (appends.length > 0) {
    const existing = byOffset.get(source.length)
    const lead = existing ?? eol
    const gap = source.trim() === '' || /\n\s*\n$/.test(`${source}${lead}`) ? '' : '\n'
    byOffset.set(source.length, `${lead}${gap}${appends.join('\n')}`)
  }
  const lineEnding = source.includes('\r\n') ? '\r\n' : '\n'
  const edits = [...byOffset.entries()].map(([at, text]) => ({
    file,
    start: at,
    end: at,
    text: text.replace(/\r?\n/g, lineEnding),
  }))
  return { missing, edits }
}

/**
 * Carries the `overrides` and `auditConfig` entries a new project gets into an existing pnpm project's
 * `pnpm-workspace.yaml`, creating the file when only the lockfile is there. A project whose root holds neither
 * file but names pnpm in `packageManager` sits below a workspace root the rule cannot see: it is told which entries
 * that root's file needs and nothing is written. Projects on other package managers are left alone.
 */
export const workspaceEntriesRule: SourceRule = {
  id: ENTRIES_RULE,
  since: '4.0.0',
  needs: 'source',
  check(ctx) {
    const kind = pnpmProjectKind(ctx)
    if (kind === undefined) return []
    const file = join(ctx.root, WORKSPACE_FILE)
    const lockfile = ctx.readFile(join(ctx.root, LOCKFILE))
    const needed = neededEntries(WORKSPACE_ENTRIES, lockfile)
    if (kind === 'nested') {
      const plan = workspacePlan(file, undefined, needed)
      if (plan.missing.length === 0) return []
      const finding: Finding = {
        id: ENTRIES_RULE,
        rule: ENTRIES_RULE,
        severity: 'info',
        tier: 'source',
        where: { file: packageJsonPath(ctx) },
        message: `the project names pnpm in packageManager but its root holds neither ${LOCKFILE} nor ${WORKSPACE_FILE}, so its workspace root lies above it; that root's ${WORKSPACE_FILE} needs ${plan.missing.join(', ')}`,
        suggestion: `merge these entries into the ${WORKSPACE_FILE} of the workspace root, then run pnpm install`,
        fix: { kind: 'manual' },
        docs: WORKSPACE_DOCS,
      }
      return [finding]
    }
    const plan = workspacePlan(file, ctx.readFile(file), needed)
    if (plan.missing.length === 0) return []
    const finding: Finding = {
      id: ENTRIES_RULE,
      rule: ENTRIES_RULE,
      severity: 'warning',
      tier: 'source',
      where: { file },
      message: `${WORKSPACE_FILE} lacks ${plan.missing.join(', ')}, so pnpm audit reports the build toolchain's advisories`,
      suggestion:
        plan.edits === undefined
          ? `merge these entries into ${WORKSPACE_FILE} by hand (its flow-style or indented keys are not merged automatically), then run pnpm install`
          : 'run fix --write, then pnpm install',
      fix: plan.edits === undefined ? { kind: 'manual' } : { kind: 'auto', edits: plan.edits },
      docs: WORKSPACE_DOCS,
    }
    return [finding]
  },
}

/** The lower bound of a `^x.y.z`, `~x.y.z` or exact `x.y.z` range, `undefined` for any other form. */
export function rangeFloor(range: string): string | undefined {
  return /^\s*[\^~]?\s*(\d+\.\d+\.\d+)\s*$/.exec(range)?.[1]
}

function nuxtRange(manifest: string): string | undefined {
  return /"nuxt"\s*:\s*"([^"]*)"/.exec(manifest)?.[1]
}

/**
 * Tells a project whose `nuxt` range starts below the lowest release the layer runs on to raise it. With pnpm it also
 * says that the template's overrides cover only the toolchain of that release. Never edits; a range in
 * another form than `^x.y.z`, `~x.y.z` or `x.y.z` is not reported.
 */
export const nuxtFloorRule: SourceRule = {
  id: NUXT_RULE,
  since: '4.0.0',
  needs: 'source',
  check(ctx) {
    const usesPnpm = pnpmProjectKind(ctx) !== undefined
    const file = packageJsonPath(ctx)
    const manifest = ctx.readFile(file)
    const range = manifest === undefined ? undefined : nuxtRange(manifest)
    const floor = range === undefined ? undefined : rangeFloor(range)
    if (floor === undefined || compareVersions(floor, WORKSPACE_ENTRIES.nuxtFloor) >= 0) return []
    const finding: Finding = {
      id: NUXT_RULE,
      rule: NUXT_RULE,
      severity: 'warning',
      tier: 'source',
      where: { file, module: 'nuxt' },
      message: `nuxt is at ${range ?? ''}, below ${WORKSPACE_ENTRIES.nuxtFloor}, the lowest release the layer runs on${usesPnpm ? `; the overrides in ${WORKSPACE_FILE} cover only the toolchain nuxt ^${WORKSPACE_ENTRIES.nuxtFloor} resolves` : ''}`,
      suggestion: `set nuxt to "^${WORKSPACE_ENTRIES.nuxtFloor}" in package.json, then ${usesPnpm ? 'run pnpm install' : 'install again'}`,
      fix: { kind: 'manual' },
      docs: WORKSPACE_DOCS,
    }
    return [finding]
  },
}
