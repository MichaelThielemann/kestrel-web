import { describe, expect, it } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { authnStorageMigrationsRule } from './authnStorageMigrationsRule'

const CONFIG_FILE = '/fake/kestrel.config.ts'

function contextFor(source: string | undefined): RuleContext {
  const project: LoadedProject = {
    input: { config: { modules: [], triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: 'kestrel-web',
    configFile: CONFIG_FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
  }
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: (file) => (file === CONFIG_FILE ? source : undefined),
    answers: new Map(),
  }
}

function config(
  authnConfig: string,
  mediaConfig = '{ prefix: "media/", storageMigrations: envStorageMigrations() }',
): string {
  return [
    'import { envStorageMigrations } from "#kestrel/config";',
    'export default defineConfig({',
    '  modules: [',
    `    { use: "@michaelthielemann/kestrel-media-default", config: ${mediaConfig} },`,
    `    { use: "@michaelthielemann/kestrel-authn-multi", config: ${authnConfig} },`,
    '  ],',
    '});',
  ].join('\n')
}

describe('authnStorageMigrationsRule', () => {
  it('warns about a written authn-multi entry without storageMigrations while another entry reads the switch', async () => {
    const findings = await authnStorageMigrationsRule.check(contextFor(config('{ identifier: "username" }')))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/authn-storage-migrations',
      severity: 'warning',
      fix: { kind: 'manual' },
      where: { module: '@michaelthielemann/kestrel-authn-multi' },
    })
    expect(findings[0]?.suggestion).toContain('storageMigrations: envStorageMigrations()')
  })

  it('warns about a written authn-multi entry without storageMigrations while another entry sets apply literally', async () => {
    const source = config('{ identifier: "username" }', '{ prefix: "media/", storageMigrations: "apply" }').replace(
      'import { envStorageMigrations } from "#kestrel/config";\n',
      '',
    )
    const findings = await authnStorageMigrationsRule.check(contextFor(source))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      rule: 'preset/authn-storage-migrations',
      severity: 'warning',
      fix: { kind: 'manual' },
    })
    expect(findings[0]?.suggestion).toContain('storageMigrations: "apply"')
  })

  it('is silent when the other entries set check literally and nothing reads the switch', async () => {
    const source = config('{ identifier: "username" }', '{ prefix: "media/", storageMigrations: "check" }').replace(
      'import { envStorageMigrations } from "#kestrel/config";\n',
      '',
    )
    expect(await authnStorageMigrationsRule.check(contextFor(source))).toEqual([])
  })

  it('is silent when the entry sets storageMigrations, in any form', async () => {
    expect(
      await authnStorageMigrationsRule.check(
        contextFor(config('{ identifier: "username", storageMigrations: envStorageMigrations() }')),
      ),
    ).toEqual([])
    expect(await authnStorageMigrationsRule.check(contextFor(config('{ storageMigrations: "apply" }')))).toEqual([])
  })

  it('is silent when the config never reads the switch, which leaves every module on check', async () => {
    expect(
      await authnStorageMigrationsRule.check(
        contextFor(
          config('{ identifier: "username" }', '{ prefix: "media/" }').replace(
            'import { envStorageMigrations } from "#kestrel/config";\n',
            '',
          ),
        ),
      ),
    ).toEqual([])
  })

  it('is silent for a config the preset builds, an entry whose config is not written in place, and a missing file', async () => {
    expect(
      await authnStorageMigrationsRule.check(
        contextFor(
          'import { envStorageMigrations } from "#kestrel/config";\nexport default defineConfig({ modules: presetModuleConfig(options), stepLog: envStorageMigrations() });',
        ),
      ),
    ).toEqual([])
    expect(await authnStorageMigrationsRule.check(contextFor(config('authnConfig')))).toEqual([])
    expect(await authnStorageMigrationsRule.check(contextFor(undefined))).toEqual([])
  })
})
