import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { migrationsWiringRule } from './migrationsWiringRule'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const MIGRATIONS = '@michaelthielemann/kestrel-migrations-default'
const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true })
})

function contextFor(options: {
  files: Record<string, string>
  modules: { use: string; config?: unknown }[]
}): RuleContext {
  const root = tempDir('kestrel-web-migrations-wiring-')
  created.push(root)
  for (const [rel, content] of Object.entries(options.files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true })
    writeFileSync(join(root, rel), content)
  }
  const project: LoadedProject = {
    input: { config: { modules: options.modules, triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: 'kestrel-web',
    configFile: join(root, 'kestrel.config.ts'),
    moduleFiles: new Map(),
    pipelineFiles: [],
  }
  return {
    root,
    scratch: root,
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: () => undefined,
    answers: new Map(),
  }
}

const FILES = {
  'migrations/001-rename-hero.ts': 'export default {};\n',
  'migrations/002-drop-teaser.ts': 'export default {};\n',
}

describe('migrationsWiringRule', () => {
  it('reports an error when the migrations directory holds files and the module entry lists none', async () => {
    const findings = await migrationsWiringRule.check(
      contextFor({ files: FILES, modules: [{ use: MIGRATIONS, config: { migrations: [] } }] }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ rule: 'migrations/wiring', severity: 'error', fix: { kind: 'manual' } })
    expect(findings[0]?.message).toMatch(/migrations directory holds 2 file\(s\)/)
  })

  it('follows kestrel.migrationsDir in nuxt.config.ts', async () => {
    const files = {
      'nuxt.config.ts': 'export default defineNuxtConfig({ kestrel: { migrationsDir: "app/migrations" } });\n',
      'app/migrations/001-rename-hero.ts': 'export default {};\n',
    }
    const findings = await migrationsWiringRule.check(
      contextFor({ files, modules: [{ use: MIGRATIONS, config: { migrations: [] } }] }),
    )
    expect(findings[0]?.message).toMatch(/migrations directory holds 1 file\(s\)/)
  })

  it('is silent when the entry lists migrations', async () => {
    const migration = { id: '001-rename-hero', collection: 'pages', up: () => undefined }
    expect(
      await migrationsWiringRule.check(
        contextFor({ files: FILES, modules: [{ use: MIGRATIONS, config: { migrations: [migration] } }] }),
      ),
    ).toEqual([])
  })

  it('is silent without migration files or without a migrations module entry', async () => {
    expect(
      await migrationsWiringRule.check(
        contextFor({ files: {}, modules: [{ use: MIGRATIONS, config: { migrations: [] } }] }),
      ),
    ).toEqual([])
    expect(await migrationsWiringRule.check(contextFor({ files: FILES, modules: [] }))).toEqual([])
  })
})
