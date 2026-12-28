import { describe, expect, it } from 'vitest'
import { applyEdits } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { Edit, Finding, SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { nuxtFloorRule, rangeFloor, workspaceEntriesRule } from './workspaceEntriesRule'

const ROOT = '/project'
const WORKSPACE = `${ROOT}/pnpm-workspace.yaml`
const MANIFEST = `${ROOT}/package.json`

const ENTRIES =
  "auditConfig:\n  ignoreGhsas:\n    - GHSA-gcqx-w48m-w2h4\n\noverrides:\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2\n"

function contextFor(files: Record<string, string>): SourceRuleContext {
  const all = new Map(Object.entries(files).map(([name, text]) => [`${ROOT}/${name}`, text]))
  return { root: ROOT, scratch: ROOT, readFile: (file) => all.get(file), answers: new Map() }
}

async function check(files: Record<string, string>): Promise<readonly Finding[]> {
  return workspaceEntriesRule.check(contextFor(files))
}

function editsOf(finding: Finding | undefined): Edit[] {
  return finding?.fix.kind === 'auto' ? [...finding.fix.edits] : []
}

async function fixed(files: Record<string, string>): Promise<string> {
  const findings = await check(files)
  expect(findings).toHaveLength(1)
  expect(findings[0]).toMatchObject({ rule: 'deps/workspace-entries', severity: 'warning', fix: { kind: 'auto' } })
  const { text, conflicted } = applyEdits(files['pnpm-workspace.yaml'] ?? '', editsOf(findings[0]))
  expect(conflicted).toEqual([])
  expect(await check({ ...files, 'pnpm-workspace.yaml': text })).toEqual([])
  return text
}

describe('deps/workspace-entries', () => {
  it('appends the overrides and the audit exception to a file that has neither', async () => {
    const source = 'allowBuilds:\n  esbuild: true\n'
    expect(await fixed({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': source })).toBe(`${source}\n${ENTRIES}`)
  })

  it("merges the missing overrides into the project's own overrides block and keeps its values", async () => {
    const source = "overrides:\n    'left-pad@1': ^2.0.0\n    'glob@13': ^14.1.0\n# kept\nminimumReleaseAge: 4320\n"
    const text = await fixed({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': source })
    expect(text).toBe(
      "overrides:\n    'left-pad@1': ^2.0.0\n    'glob@13': ^14.1.0\n    'minimatch@10': ^11.0.1\n    '@mapbox/node-pre-gyp>tar': ^8.0.2\n# kept\nminimumReleaseAge: 4320\n\nauditConfig:\n  ignoreGhsas:\n    - GHSA-gcqx-w48m-w2h4\n",
    )
  })

  it("adds the advisory to the project's own auditConfig block, with or without an ignoreGhsas list", async () => {
    const withList =
      "auditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n  ignoreCves: []\noverrides:\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2\n"
    expect(await fixed({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': withList })).toBe(
      "auditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n    - GHSA-gcqx-w48m-w2h4\n  ignoreCves: []\noverrides:\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2\n",
    )
    const withoutList =
      "auditConfig:\n  ignoreCves: []\noverrides:\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2"
    expect(await fixed({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': withoutList })).toBe(
      "auditConfig:\n  ignoreCves: []\n  ignoreGhsas:\n    - GHSA-gcqx-w48m-w2h4\noverrides:\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2",
    )
  })

  it('reads a compact list and quoted advisories as present', async () => {
    expect(
      await check({
        'pnpm-lock.yaml': '',
        'pnpm-workspace.yaml':
          "auditConfig:\n  ignoreGhsas:\n  - 'GHSA-gcqx-w48m-w2h4'\noverrides:\n  \"glob@13\": ^14.0.2\n  minimatch@10: ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2\n",
      }),
    ).toEqual([])
  })

  it('creates the file next to a lockfile that has none', async () => {
    const findings = await check({ 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n" })
    expect(findings).toHaveLength(1)
    expect(editsOf(findings[0])).toEqual([{ file: WORKSPACE, start: 0, end: 0, text: ENTRIES, create: true }])
  })

  it('leaves a flow-style key to the operator', async () => {
    const findings = await check({
      'pnpm-lock.yaml': '',
      'pnpm-workspace.yaml':
        "auditConfig: { ignoreGhsas: [GHSA-gcqx-w48m-w2h4] }\noverrides: { 'left-pad@1': ^2.0.0 }\n",
    })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ severity: 'warning', fix: { kind: 'manual' } })
    expect(findings[0]?.message).toContain("'glob@13': ^14.0.2")
    expect(findings[0]?.message).not.toContain('GHSA-gcqx-w48m-w2h4')
    expect(
      await check({
        'pnpm-lock.yaml': '',
        'pnpm-workspace.yaml':
          "auditConfig: { ignoreGhsas: [GHSA-gcqx-w48m-w2h4] }\noverrides: { 'glob@13': ^14.0.2, 'minimatch@10': ^11.0.1, '@mapbox/node-pre-gyp>tar': ^8.0.2 }\n",
      }),
    ).toEqual([])
  })

  it('reads past a leading byte order mark, keeps it and adds no second top-level key', async () => {
    const source = "\uFEFFoverrides:\n  'left-pad@1': ^2.0.0\n"
    const text = await fixed({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': source })
    expect(text).toBe(
      "\uFEFFoverrides:\n  'left-pad@1': ^2.0.0\n  'glob@13': ^14.0.2\n  'minimatch@10': ^11.0.1\n  '@mapbox/node-pre-gyp>tar': ^8.0.2\n\nauditConfig:\n  ignoreGhsas:\n    - GHSA-gcqx-w48m-w2h4\n",
    )
    expect(text.match(/^\uFEFF?overrides:/gm)).toHaveLength(1)
  })

  it('leaves a document whose mapping is indented as a whole to the operator', async () => {
    const findings = await check({
      'pnpm-lock.yaml': '',
      'pnpm-workspace.yaml': "  overrides:\n    'left-pad@1': ^2.0.0\n",
    })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ severity: 'warning', fix: { kind: 'manual' } })
    expect(findings[0]?.message).toContain("'glob@13': ^14.0.2")
    expect(
      await check({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': `  ${ENTRIES.replace(/\n(?!$)/g, '\n  ')}` }),
    ).toEqual([])
  })

  it("writes the inserted lines with the file's own CRLF line ending", async () => {
    const source = "overrides:\r\n  'left-pad@1': ^2.0.0\r\n"
    const text = await fixed({ 'pnpm-lock.yaml': '', 'pnpm-workspace.yaml': source })
    expect(text).toBe(
      `${source}  'glob@13': ^14.0.2\r\n  'minimatch@10': ^11.0.1\r\n  '@mapbox/node-pre-gyp>tar': ^8.0.2\r\n\r\nauditConfig:\r\n  ignoreGhsas:\r\n    - GHSA-gcqx-w48m-w2h4\r\n`,
    )
    expect(text.replace(/\r\n/g, '')).not.toContain('\n')
  })

  it('says nothing in a project on another package manager', async () => {
    expect(await check({ 'package.json': '{ "packageManager": "npm@10.9.0" }', 'package-lock.json': '{}' })).toEqual([])
    expect(await check({ 'package.json': '{}' })).toEqual([])
  })

  it('writes nothing in a project below a workspace root it cannot see and names the entries that root needs', async () => {
    const findings = await check({ 'package.json': '{ "packageManager": "pnpm@11.2.2" }' })
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ severity: 'info', fix: { kind: 'manual' }, where: { file: MANIFEST } })
    expect(findings[0]?.message).toContain('GHSA-gcqx-w48m-w2h4')
    expect(editsOf(findings[0])).toEqual([])
  })

  it('no longer asks for an override the lockfile has outgrown', async () => {
    const lockfile =
      "packages:\n\n  '@vercel/nft@1.11.2':\n    resolution: {}\n\n  readdir-glob@3.0.0:\n    resolution: {}\n"
    const findings = await check({
      'pnpm-lock.yaml': lockfile,
      'pnpm-workspace.yaml': 'auditConfig:\n  ignoreGhsas:\n    - GHSA-gcqx-w48m-w2h4\n',
    })
    expect(findings[0]?.message).toContain("'minimatch@10'")
    expect(findings[0]?.message).not.toContain("'glob@13'")
  })
})

describe('deps/nuxt-floor', () => {
  async function nuxt(
    range: string,
    files: Record<string, string> = { 'pnpm-lock.yaml': '' },
  ): Promise<readonly Finding[]> {
    return nuxtFloorRule.check(contextFor({ ...files, 'package.json': `{ "dependencies": { "nuxt": "${range}" } }` }))
  }

  it.each(['^4.5.2', '^4.6.4', '~4.7.0', '4.6.0', '^3.17.0'])(
    'tells a pnpm project on nuxt %s to raise it, without an edit',
    async (range) => {
      const findings = await nuxt(range)
      expect(findings).toHaveLength(1)
      expect(findings[0]).toMatchObject({ rule: 'deps/nuxt-floor', severity: 'warning', fix: { kind: 'manual' } })
      expect(findings[0]?.suggestion).toContain('"^4.7.1"')
    },
  )

  it.each(['^4.7.1', '4.8.0', '~5.0.0', 'latest', '>=4.0.0', '^4'])('leaves nuxt %s alone', async (range) => {
    expect(await nuxt(range)).toEqual([])
  })

  it('tells a project with another package manager too, without a word on pnpm', async () => {
    const [finding, ...rest] = await nuxt('^4.6.4', {})
    expect(rest).toEqual([])
    expect(finding?.message).toBe('nuxt is at ^4.6.4, below 4.7.1, the lowest release the layer runs on')
    expect(finding?.suggestion).toBe('set nuxt to "^4.7.1" in package.json, then install again')
    expect(await nuxt('^4.7.1', {})).toEqual([])
  })

  it('reads the floor of the range forms it knows', () => {
    expect(rangeFloor('^4.6.4')).toBe('4.6.4')
    expect(rangeFloor(' ~ 4.6.3 ')).toBe('4.6.3')
    expect(rangeFloor('4.6.3 || 5')).toBeUndefined()
  })
})
