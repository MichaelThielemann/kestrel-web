import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  classifySource,
  findShadowing,
  PUBLIC_HELPERS,
  shadowingMessage,
  type ImportEntry,
  type ImportRoots,
} from './shadowing'

const roots: ImportRoots = {
  layerRoots: ['/pkg/layers/core', '/pkg/layers/admin', '/pkg/layers/public'],
  appRoots: ['/project/app'],
}

const probeNames = new Set(['useToast', 'useMediaQuery'])

const layerToast: ImportEntry = {
  name: 'useToast',
  from: '/pkg/layers/admin/app/composables/useToast.ts',
  priority: -1,
}

describe('classifySource', () => {
  it('sorts a path into layer, app or module', () => {
    expect(classifySource('/pkg/layers/admin/app/composables/useToast.ts', roots)).toBe('layer')
    expect(classifySource('/project/app/composables/useToast.ts', roots)).toBe('app')
    expect(classifySource('/project/node_modules/some-module/runtime/useToast.ts', roots)).toBe('module')
    expect(classifySource('@vueuse/core', roots)).toBe('module')
    expect(classifySource('#app/composables/announcer', roots)).toBe('module')
  })

  it('does not take a sibling directory with a common name prefix for the root', () => {
    expect(classifySource('/project/app-extra/useToast.ts', roots)).toBe('module')
    expect(classifySource('/pkg/layers/admin-extra/useToast.ts', roots)).toBe('module')
  })

  it('never counts a path inside node_modules as app, even below an app root', () => {
    expect(classifySource('/project/app/node_modules/some-module/useToast.ts', roots)).toBe('module')
  })

  it('counts a path that lies in a layer root and in an app root as layer', () => {
    expect(
      classifySource('/pkg/layers/core/app/utils/cast.ts', { layerRoots: ['/pkg/layers/core'], appRoots: ['/pkg'] }),
    ).toBe('layer')
  })
})

describe('findShadowing', () => {
  it('reports an app file that exports a layer name with the name and both paths', () => {
    const app: ImportEntry = { name: 'useToast', from: '/project/app/composables/useToast.ts', priority: 0 }
    const findings = findShadowing([layerToast, app], roots, probeNames)
    expect(findings).toEqual([{ name: 'useToast', layerSources: [layerToast.from], source: app.from, kind: 'app' }])
    const message = shadowingMessage(findings[0]!, '/project')
    expect(message).toContain('"useToast"')
    expect(message).toContain('app/composables/useToast.ts')
    expect(message).toContain('/pkg/layers/admin/app/composables/useToast.ts')
    expect(message).toContain('Rename')
  })

  it('reports an inline module import without a rename hint', () => {
    const inline: ImportEntry = { name: 'useToast', from: '/project/node_modules/@scope/ui/dist/runtime/useToast.mjs' }
    const findings = findShadowing([layerToast, inline], roots, probeNames)
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ name: 'useToast', kind: 'module', source: inline.from })
    expect(shadowingMessage(findings[0]!, '/project')).not.toContain('Rename')
  })

  it('reports a scanned directory outside every layer and app root as a module source', () => {
    const scanned: ImportEntry = {
      name: 'useToast',
      from: '/project/node_modules/@scope/ui/dist/runtime/composables/useToast.js',
      priority: undefined,
    }
    expect(findShadowing([layerToast, scanned], roots, probeNames)[0]?.kind).toBe('module')
  })

  it('reports a preset import and takes the name from `as`', () => {
    const preset: ImportEntry = { name: 'useMediaQuery', as: 'useMediaQuery', from: '@vueuse/core' }
    const layerQuery: ImportEntry = {
      name: 'useMediaQuery',
      from: '/pkg/layers/admin/app/composables/useMediaQuery.ts',
      priority: -1,
    }
    expect(findShadowing([layerQuery, preset], roots, probeNames)).toEqual([
      { name: 'useMediaQuery', layerSources: [layerQuery.from], source: '@vueuse/core', kind: 'module' },
    ])
    const aliased: ImportEntry = { name: 'other', as: 'useToast', from: '@scope/ui' }
    expect(findShadowing([layerToast, aliased], roots, probeNames)).toHaveLength(1)
  })

  it('reports one finding per replacing source', () => {
    const first: ImportEntry = { name: 'useToast', from: '@scope/ui' }
    const second: ImportEntry = { name: 'useToast', from: '/project/app/composables/useToast.ts', priority: 0 }
    expect(
      findShadowing([layerToast, first, second, first], roots, probeNames).map((finding) => finding.source),
    ).toEqual(['@scope/ui', '/project/app/composables/useToast.ts'])
  })

  it('stays silent about names that several layer files export', () => {
    const first: ImportEntry = { name: 'choiceField', from: '/pkg/layers/core/app/utils/fields.ts', priority: -2 }
    const second: ImportEntry = { name: 'choiceField', from: '/pkg/layers/admin/app/utils/fields.ts', priority: -1 }
    expect(findShadowing([first, second], roots, probeNames)).toEqual([])
  })

  it('stays silent about a name that only one layer exports', () => {
    const api: ImportEntry = { name: 'useApi', from: '/pkg/layers/core/app/composables/useApi.ts', priority: -2 }
    expect(findShadowing([api], roots)).toEqual([])
  })

  it('reports a project auto-import that replaces a core layer export', () => {
    const api: ImportEntry = { name: 'useApi', from: '/pkg/layers/core/app/composables/useApi.ts', priority: -2 }
    const app: ImportEntry = { name: 'useApi', from: '/project/app/composables/useApi.ts', priority: 0 }
    expect(findShadowing([api, app], roots)).toEqual([
      { name: 'useApi', layerSources: [api.from], source: app.from, kind: 'app' },
    ])
  })

  it('ignores type-only entries and names no layer exports', () => {
    const typed: ImportEntry = { name: 'useToast', from: '@scope/ui', type: true }
    const unrelated: ImportEntry = { name: 'useThing', from: '@scope/ui' }
    expect(findShadowing([layerToast, typed, unrelated], roots, probeNames)).toEqual([])
  })

  it("ignores a source that ranks below the layer's export, as an extended layer listed after the layers does", () => {
    const lower: ImportEntry = { name: 'useToast', from: '/project/app/composables/useToast.ts', priority: -5 }
    expect(findShadowing([layerToast, lower], roots, probeNames)).toEqual([])
  })
})

describe('shadowingMessage', () => {
  it('shows paths inside the project relative and leaves other paths and specifiers alone', () => {
    const message = shadowingMessage(
      {
        name: 'useToast',
        layerSources: ['/pkg/layers/admin/app/composables/useToast.ts'],
        source: '@scope/ui',
        kind: 'module',
      },
      '/project',
    )
    expect(message).toContain('from @scope/ui')
    expect(message).toContain('/pkg/layers/admin/app/composables/useToast.ts')
  })
})

describe('the reported names', () => {
  it('are the helpers the consuming guide lists', () => {
    const guide = readFileSync(
      fileURLToPath(new URL('../../../../docs/consuming-kestrel-web.md', import.meta.url)),
      'utf-8',
    )
    const listed = /Reported are the helpers this guide offers for your own calls:([\s\S]*?)\n\n/.exec(guide)?.[1] ?? ''
    const names = [...listed.matchAll(/`([A-Za-z]+)`/g)].map((match) => match[1])
    expect([...names].sort()).toEqual([...PUBLIC_HELPERS].sort())
  })

  it('leave other layer exports alone and report a listed helper by default', () => {
    const other: ImportEntry = { name: 'useToast', from: '/project/app/composables/useToast.ts', priority: 0 }
    expect(findShadowing([layerToast, other], roots)).toEqual([])
    const helper: ImportEntry = {
      name: 'useSitePage',
      from: '/pkg/layers/public/app/composables/useSite.ts',
      priority: -1,
    }
    const own: ImportEntry = { name: 'useSitePage', from: '/project/app/composables/useSitePage.ts', priority: 0 }
    expect(findShadowing([helper, own], roots)).toEqual([
      { name: 'useSitePage', layerSources: [helper.from], source: own.from, kind: 'app' },
    ])
  })
})
