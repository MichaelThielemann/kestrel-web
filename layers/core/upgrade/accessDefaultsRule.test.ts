import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Finding, SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { accessDefaultsRule } from './accessDefaultsRule'
import { layerRules } from './rules'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const created: string[] = []

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true })
})

function projectWith(nuxtConfig: string | undefined): SourceRuleContext {
  const root = tempDir('kestrel-web-access-defaults-')
  created.push(root)
  if (nuxtConfig !== undefined) writeFileSync(join(root, 'nuxt.config.ts'), nuxtConfig)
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

async function idsFor(nuxtConfig: string | undefined): Promise<string[]> {
  const findings: readonly Finding[] = await accessDefaultsRule.check(projectWith(nuxtConfig))
  return findings.map((finding) => finding.id)
}

describe('runtime/access-defaults', () => {
  it("is one of the layer's rules", () => {
    expect(layerRules).toContain(accessDefaultsRule)
  })

  it('notes the probe details default as information that changes nothing', async () => {
    const findings = await accessDefaultsRule.check(projectWith(undefined))
    const probe = findings.find((finding) => finding.id === 'runtime/access-defaults:probeDetails')
    expect(probe).toMatchObject({ severity: 'info', fix: { kind: 'none' } })
    expect(probe?.suggestion).toContain('NUXT_KESTREL_ACCESS_PROBE_DETAILS=all')
    expect(probe?.docs).toMatch(/#runtime-access-defaults$/)
  })

  it('notes the HSTS default with the proxy line and the way to turn it off', async () => {
    const findings = await accessDefaultsRule.check(projectWith(undefined))
    const hsts = findings.find((finding) => finding.id === 'runtime/access-defaults:hstsMaxAge')
    expect(hsts).toMatchObject({ severity: 'info', fix: { kind: 'none' } })
    expect(hsts?.suggestion).toContain('proxy_hide_header Strict-Transport-Security')
    expect(hsts?.suggestion).toContain('NUXT_KESTREL_HSTS_MAX_AGE=0')
    expect(
      await idsFor('export default defineNuxtConfig({ runtimeConfig: { kestrel: { hstsMaxAge: 0 } } });\n'),
    ).not.toContain('runtime/access-defaults:hstsMaxAge')
  })

  it('notes the stripped site credentials with the way back', async () => {
    const findings = await accessDefaultsRule.check(projectWith(undefined))
    expect(findings.find((finding) => finding.id === 'runtime/access-defaults:siteCredentials')?.suggestion).toContain(
      'NUXT_KESTREL_ACCESS_SITE_CREDENTIALS=all',
    )
  })

  it("leaves out a key the project's nuxt.config.ts sets itself", async () => {
    expect(
      await idsFor(
        'export default defineNuxtConfig({ runtimeConfig: { kestrel: { access: { probeDetails: "all" } } } });\n',
      ),
    ).not.toContain('runtime/access-defaults:probeDetails')
    expect(
      await idsFor(
        'export default defineNuxtConfig({ runtimeConfig: { kestrel: { access: { probeDetailsLog: true } } } });\n',
      ),
    ).toContain('runtime/access-defaults:probeDetails')
  })
})
