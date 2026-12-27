import { describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { layerHostProblems } from '../server/utils/host-checks'
import type { ModuleEntry, PresetModuleConfigOptions } from './config'
import { checkPreset, presetModuleConfig } from './index'
import type { PresetOptions } from './index'

const CODE = 'preset/hand-written-modules'
const SQLITE = '@michaelthielemann/kestrel-persistence-sqlite'

const built = (extra: Partial<PresetModuleConfigOptions> = {}): ModuleEntry[] =>
  presetModuleConfig({
    dataDir: '/srv/data',
    blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: '/srv/data/blobs' } },
    model: {
      locales: ['en'],
      defaultLocale: 'en',
      types: { pages: { kind: 'multi', fields: { title: { type: 'text' }, slug: { type: 'slug' } } } },
    },
    features: [],
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    ...extra,
  })

const found = (modules: readonly ModuleEntry[]) =>
  checkPreset(boundaryCast<PresetOptions>({ modules, features: [], unlimitedLogin: true }, 'json')).warnings.filter(
    (warning) => warning.code === CODE,
  )

const written = (): ModuleEntry[] =>
  built().map(({ use, config, defaults }) => ({
    use,
    config:
      defaults === undefined
        ? config
        : { ...defaults.values, ...boundaryCast<Record<string, unknown>>(config ?? {}, 'json') },
  }))

describe('a module list written out by hand', () => {
  it('is warned about once, with the cause and the way to the builder', () => {
    expect(found(written())).toEqual([
      {
        code: CODE,
        message:
          'preset: the module list does not come from presetModuleConfig(), so the settings it derives and the upgrade rules that rewrite its output do not reach the list',
        hint: 'build the list with presetModuleConfig(), put differences into overrides and append modules of your own; see "What the builder expands to" in docs/consuming-kestrel-web.md',
      },
    ])
  })

  it('is a warning to kestrel check, with the fix', () => {
    const presetWarnings = found(written())
    const problems = layerHostProblems({
      configModules: [],
      modules: {},
      pipelines: [],
      collectionsUi: {},
      presetProblems: [],
      presetWarnings,
      bootErrors: [],
      complete: true,
    })
    expect(problems).toEqual([
      expect.objectContaining({ code: CODE, severity: 'warning', hint: presetWarnings[0]?.hint }),
    ])
  })

  it.each([
    ['the list presetModuleConfig() builds', built()],
    ['a list with overrides', built({ overrides: { [SQLITE]: { file: '/srv/other.db' } } })],
    ['a list with a module of the project appended', [...built(), { use: './modules/own', config: {} }]],
    ["a list mapped from the builder's", built().map((entry) => ({ ...entry }))],
    [
      'a list from the builder in which only the SQLite entry was replaced',
      built().map((entry) => (entry.use === SQLITE ? { use: SQLITE, config: { file: '/srv/other.db' } } : entry)),
    ],
    ['a list without the SQLite module', written().filter((entry) => entry.use !== SQLITE)],
  ])('is not reported for %s', (_label, modules) => {
    expect(found(modules)).toEqual([])
  })
})
