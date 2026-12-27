import { describe, expect, it } from 'vitest'
import { createLayerPlugin } from './plugin'

const INDEPENDENT_OF_VERSION = [
  'preset/problem',
  'preset/override-drift',
  'preset/data-public-beyond-grants',
  'preset/relation-settings-unused',
]

describe("the layer's rules and the layer version they arrived in", () => {
  const rules = createLayerPlugin().rules ?? []

  it('gives every rule the version its change arrived in, except the ones that compare the project with the installed layer', () => {
    const without = rules.filter((rule) => rule.since === undefined).map((rule) => rule.id)
    expect(without.sort()).toEqual([...INDEPENDENT_OF_VERSION].sort())
  })

  it('uses plain versions the engine can compare', () => {
    for (const rule of rules) if (rule.since !== undefined) expect(rule.since).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('marks the rules added after 3.0.1 as arrived in 4.0.0', () => {
    const added = [
      'deps/workspace-entries',
      'deps/nuxt-floor',
      'deps/workspace-review',
      'preset/robots-policy',
      'site/raw-html',
      'blocks/condition',
      'preset/delivery-dependencies',
      'admin/field-registry',
      'admin/theme-tokens',
      'migrations/wiring',
      'preset/renderer-fetch-timeout',
      'server/status-filter-failure',
      'runtime/access-defaults',
      'preset/restore-checksum',
      'preset/audit-retention',
      'preset/authn-storage-migrations',
      'preset/translation-delete-permission',
      'preset/write-precondition',
      'model/builtin-field-type-name',
      'model/datetime-time-precision',
      'config/site-time-zone',
      'preset/migrate-on-restore',
      'preset/media-text-origin-grant',
      'config/cron-time-zone',
      'preset/own-body-schema',
    ]
    expect(
      rules
        .filter((rule) => rule.since === '4.0.0')
        .map((rule) => rule.id)
        .sort(),
    ).toEqual([...added].sort())
  })

  it('has no two rules with one id', () => {
    const ids = rules.map((rule) => rule.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
