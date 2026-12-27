import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { statusFilterFailureRule } from './statusFilterFailureRule'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop() ?? '', { recursive: true, force: true })
})

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = tempDir('kestrel-web-status-filter-failure-')
  created.push(root)
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  return {
    root,
    scratch: root,
    readFile: (file) => {
      try {
        return readFileSync(file, 'utf8')
      } catch {
        return undefined
      }
    },
    answers: new Map(),
  }
}

describe('statusFilterFailureRule', () => {
  it("reports a call in the project's server code as an error, naming the file and the line", async () => {
    const ctx = projectWith({
      'server/plugins/drafts.ts':
        'export default defineNitroPlugin(() => {\n  const failure = projectStatusFilterFailure(modules, config.modules, owner, ui, pipelines)\n})\n',
    })
    const findings = await statusFilterFailureRule.check(ctx)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'server/status-filter-failure',
      severity: 'error',
      fix: { kind: 'manual' },
    })
    expect(findings[0]?.message).toBe(
      'server/plugins/drafts.ts calls projectStatusFilterFailure at line 2, which the layer no longer provides',
    )
    expect(findings[0]?.suggestion).toContain('projectStatusFilter()')
  })

  it('reports a call of statusFilterWarning, naming it next to the other name in the same file', async () => {
    const ctx = projectWith({
      'server/utils/drafts.ts':
        'const failure = projectStatusFilterFailure(a, b, c, d, e)\nconst warning = statusFilterWarning(problems)\n',
    })
    const findings = await statusFilterFailureRule.check(ctx)
    expect(findings.map((f) => f.message)).toEqual([
      'server/utils/drafts.ts calls projectStatusFilterFailure at line 1, statusFilterWarning at line 2, which the layer no longer provides',
    ])
  })

  it('is quiet about projectStatusFilter, a longer name and code outside server/', async () => {
    const ctx = projectWith({
      'server/plugins/drafts.ts':
        'const { failure } = projectStatusFilter(modules, config.modules, owner, ui, pipelines, http)\nconst myprojectStatusFilterFailure = 1\n',
      'app/plugins/x.ts': 'projectStatusFilterFailure()\n',
      'server/node_modules/pkg/index.js': 'projectStatusFilterFailure()\n',
    })
    expect(await statusFilterFailureRule.check(ctx)).toEqual([])
  })
})
