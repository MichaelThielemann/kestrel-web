import { describe, expect, it } from 'vitest'
import type { InsightsConfigVariable, InsightsManifest, InsightsModule } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import {
  configCategory,
  configCounts,
  configHasDefault,
  configNotOkCount,
  configRowMatches,
  configRows,
  configSetText,
} from './insights-config'

function variable(patch: Partial<InsightsConfigVariable> = {}): InsightsConfigVariable {
  return { path: 'a', type: 'string', required: false, secret: false, set: true, ...patch }
}

function moduleWith(name: string, variables: InsightsConfigVariable[]): InsightsModule {
  return boundaryCast<InsightsModule>(
    {
      name,
      use: name,
      version: null,
      provides: [],
      requires: [],
      optional: [],
      emits: [],
      config: { schema: {}, variables },
      steps: [],
      eventHook: false,
      atomicScope: false,
    },
    'json',
  )
}

function manifestOf(...modules: InsightsModule[]): InsightsManifest {
  return boundaryCast<InsightsManifest>(
    {
      generatedAt: 0,
      core: { version: '1' },
      contracts: [],
      modules,
      steps: [],
      pipelines: [],
      triggers: { http: [], events: [], crons: [] },
      warnings: [],
    },
    'json',
  )
}

describe('configCategory', () => {
  it('is not ok for a missing required value only', () => {
    expect(configCategory(variable({ status: 'missing', set: false, required: true }))).toBe('notOk')
    expect(configCategory(variable({ status: 'missing', set: false, required: false }))).toBe('ok')
  })

  it('is default when the default applies and ok when a value is set', () => {
    expect(configCategory(variable({ status: 'default', set: false }))).toBe('default')
    expect(configCategory(variable({ status: 'set' }))).toBe('ok')
  })

  it('derives the status from the set flag when the backend sends none', () => {
    expect(configCategory(variable({ set: false, required: true }))).toBe('notOk')
    expect(configCategory(variable({ set: true }))).toBe('ok')
  })
})

describe('configRows', () => {
  const manifest = manifestOf(
    moduleWith('b', [
      variable({ path: 'ok', status: 'set' }),
      variable({ path: 'gone', required: true, set: false, status: 'missing' }),
    ]),
    moduleWith('a', [
      variable({ path: 'dflt', set: false, status: 'default', default: 1 }),
      variable({ path: 'gone2', required: true, set: false, status: 'missing' }),
    ]),
  )

  it('puts missing required values first, then active defaults, then the rest, each group by module', () => {
    expect(configRows(manifest).map((r) => `${r.module}.${r.variable.path}`)).toEqual([
      'a.gone2',
      'b.gone',
      'a.dflt',
      'b.ok',
    ])
  })

  it('counts every category and the missing required values of a manifest', () => {
    expect(configCounts(configRows(manifest))).toEqual({ all: 4, notOk: 2, default: 1, ok: 1 })
    expect(configNotOkCount(manifest)).toBe(2)
  })

  it('matches a row by module, key or value within the chosen module', () => {
    const [row] = configRows(manifest)
    expect(configRowMatches(row!, 'gone2', '')).toBe(true)
    expect(configRowMatches(row!, '', 'a')).toBe(true)
    expect(configRowMatches(row!, '', 'b')).toBe(false)
    expect(configRowMatches(row!, 'nothing', '')).toBe(false)
  })
})

describe('configSetText', () => {
  it('is empty while only the default is in effect and shows a value that differs from the default', () => {
    expect(configSetText(variable({ status: 'default', set: false, default: 3, value: 3 }))).toBeNull()
    expect(configSetText(variable({ status: 'default', set: false, default: 3, value: 5 }))).toBeNull()
    expect(configSetText(variable({ status: 'set', default: 3, value: 3 }))).toBe('3')
  })
})

describe('configHasDefault', () => {
  it('counts the value in effect as the default while the default applies, so a preset value never reads as set', () => {
    expect(configHasDefault(variable({ status: 'default', set: false, value: 5 }))).toBe(true)
    expect(configHasDefault(variable({ status: 'set', value: 5 }))).toBe(false)
    expect(configHasDefault(variable({ status: 'set', default: 3, value: 5 }))).toBe(true)
  })
})
