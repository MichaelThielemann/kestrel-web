import { spawnSync } from 'node:child_process'
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { goldenCases } from '../layers/core/pipelines/__fixtures__/golden-cases'
import { tempDir } from '../test-setup/temp-dir.ts'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const fixtureDir = fileURLToPath(new URL('../layers/core/pipelines/__fixtures__', import.meta.url))

function run(args: string[]): { status: number | null; stderr: string } {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/golden-fixtures.ts', ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: 60_000,
  })
  return { status: result.status, stderr: result.stderr }
}

describe('golden-fixtures.ts', { timeout: 60_000 }, () => {
  const workDir = tempDir('kestrel-golden-fixtures-')

  afterAll(() => {
    rmSync(workDir, { recursive: true, force: true })
  })

  it('checks clean against the committed fixtures', () => {
    expect(run(['--check']).status).toBe(0)
  })

  it('fails and names the update command when a fixture was edited', () => {
    for (const goldenCase of goldenCases)
      copyFileSync(join(fixtureDir, goldenCase.file), join(workDir, goldenCase.file))
    const edited = join(workDir, 'synthetic.json')
    writeFileSync(
      edited,
      readFileSync(edited, 'utf8').replace('"pipelines": {', '"pipelines": {\n    "addedByHand": [],'),
    )

    const { status, stderr } = run(['--check', '--dir', workDir])
    expect(status).toBe(1)
    expect(stderr).toContain('synthetic.json')
    expect(stderr).toContain('pnpm golden:update')
  })

  it('refuses --dir without a directory', () => {
    const { status, stderr } = run(['--check', '--dir'])
    expect(status).toBe(2)
    expect(stderr).toContain('--dir needs a directory')
  })

  it('writes fixtures that match the committed ones byte for byte', () => {
    const target = join(workDir, 'written')
    expect(run(['--dir', target]).status).toBe(0)
    for (const goldenCase of goldenCases) {
      expect(readFileSync(join(target, goldenCase.file), 'utf8')).toBe(
        readFileSync(join(fixtureDir, goldenCase.file), 'utf8'),
      )
    }
  })
})
