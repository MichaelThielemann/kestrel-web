import { describe, expect, it } from 'vitest'
import type { Finding, SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { compareVersions, lockfileVersions } from './pnpmWorkspace'
import { createWorkspaceReviewRule } from './workspaceReviewRule'

const ROOT = '/project'
const WORKSPACE =
  "auditConfig:\n  ignoreGhsas:\n    - GHSA-gcqx-w48m-w2h4\n\noverrides:\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n"
const OLD_LOCKFILE =
  "lockfileVersion: '9.0'\n\npackages:\n\n  '@vercel/nft@1.1.1':\n    resolution: {}\n\n  readdir-glob@3.0.0:\n    resolution: {}\n\nsnapshots:\n\n  '@vercel/nft@1.1.1(rollup@4.50.0)':\n    dependencies:\n      glob: 13.0.0\n"

function contextFor(files: Record<string, string>): SourceRuleContext {
  const all = new Map(Object.entries(files).map(([name, text]) => [`${ROOT}/${name}`, text]))
  return { root: ROOT, scratch: ROOT, readFile: (file) => all.get(file), answers: new Map() }
}

async function review(day: string, files: Record<string, string>): Promise<readonly Finding[]> {
  return createWorkspaceReviewRule(() => new Date(`${day}T12:00:00Z`)).check(contextFor(files))
}

describe('deps/workspace-review', () => {
  it('reports an audit exception the project lists once its review date has passed, not before', async () => {
    const files = { 'pnpm-workspace.yaml': WORKSPACE, 'pnpm-lock.yaml': OLD_LOCKFILE }
    expect(await review('2027-02-13', files)).toEqual([])
    const findings = await review('2027-02-14', files)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      id: 'deps/workspace-review:GHSA-gcqx-w48m-w2h4',
      rule: 'deps/workspace-review',
      severity: 'warning',
      fix: { kind: 'none' },
    })
    expect(findings[0]?.message).toContain('2027-02-13')
  })

  it('says nothing about an exception the project does not list', async () => {
    expect(
      await review('2030-01-01', {
        'pnpm-workspace.yaml': "overrides:\n  'glob@13': ^14.0.2\n",
        'pnpm-lock.yaml': OLD_LOCKFILE,
      }),
    ).toEqual([])
  })

  it("reports an override once every version of its criterion's package the lockfile resolves reaches the bound", async () => {
    const lockfile =
      "packages:\n\n  '@vercel/nft@1.11.2':\n    resolution: {}\n\n  '@vercel/nft@1.12.0':\n    resolution: {}\n\n  readdir-glob@3.0.0:\n    resolution: {}\n"
    const findings = await review('2026-12-01', { 'pnpm-workspace.yaml': WORKSPACE, 'pnpm-lock.yaml': lockfile })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ id: 'deps/workspace-review:glob@13', severity: 'info', fix: { kind: 'none' } })
    expect(findings[0]?.suggestion).toContain("'glob@13'")
  })

  it('keeps an override while any resolved version is below the bound, the package is not resolved or there is no lockfile', async () => {
    const mixed =
      "packages:\n\n  '@vercel/nft@1.1.1':\n    resolution: {}\n\n  '@vercel/nft@1.11.2':\n    resolution: {}\n"
    expect(await review('2026-12-01', { 'pnpm-workspace.yaml': WORKSPACE, 'pnpm-lock.yaml': mixed })).toEqual([])
    expect(
      await review('2026-12-01', { 'pnpm-workspace.yaml': WORKSPACE, 'pnpm-lock.yaml': 'packages: {}\n' }),
    ).toEqual([])
    expect(await review('2026-12-01', { 'pnpm-workspace.yaml': WORKSPACE })).toEqual([])
  })

  it('says nothing about an override the project does not carry', async () => {
    const lockfile = 'packages:\n\n  readdir-glob@4.0.0:\n    resolution: {}\n'
    expect(
      await review('2026-12-01', {
        'pnpm-workspace.yaml': "overrides:\n  'glob@13': ^14.0.2\n",
        'pnpm-lock.yaml': lockfile,
      }),
    ).toEqual([])
  })

  it("says nothing without a pnpm-workspace.yaml in the project's root", async () => {
    expect(await review('2030-01-01', { 'pnpm-lock.yaml': OLD_LOCKFILE })).toEqual([])
    expect(await review('2030-01-01', { 'package.json': '{ "packageManager": "pnpm@11.2.2" }' })).toEqual([])
  })
})

describe('lockfileVersions', () => {
  it('reads package keys of a version 9 and a version 6 lockfile, not dependency references', () => {
    expect(lockfileVersions(OLD_LOCKFILE, '@vercel/nft')).toEqual(['1.1.1'])
    expect(lockfileVersions(OLD_LOCKFILE, 'glob')).toEqual([])
    expect(lockfileVersions('packages:\n\n  /readdir-glob@1.1.3:\n    resolution: {}\n', 'readdir-glob')).toEqual([
      '1.1.3',
    ])
    expect(lockfileVersions('packages:\n\n  readdir-glob-extra@4.0.0:\n    resolution: {}\n', 'readdir-glob')).toEqual(
      [],
    )
  })

  it('compares versions numerically', () => {
    expect(compareVersions('1.11.2', '1.9.9')).toBeGreaterThan(0)
    expect(compareVersions('4.0.0', '4.0.0')).toBe(0)
    expect(compareVersions('3.10.0', '4.0.0')).toBeLessThan(0)
  })
})
