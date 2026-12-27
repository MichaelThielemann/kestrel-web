import { describe, expect, it } from 'vitest'
import { applyEdits } from '@michaelthielemann/kestrel-upgrade/codemods'
import type { Finding, LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { definePipeline } from '@michaelthielemann/kestrel/definePipeline'
import type { PipelineEntry } from '@michaelthielemann/kestrel/definePipeline'
import { deliveryDependenciesRule } from './deliveryDependenciesRule'

function stepsOf(value: unknown): PipelineEntry[] {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is PipelineEntry => typeof entry === 'string' || (typeof entry === 'object' && entry !== null),
      )
    : []
}

const FILE = '/fake/kestrel.config.ts'
const QUEUE = '@michaelthielemann/kestrel-events-queue'
const DELIVERY_STATIC = '@michaelthielemann/kestrel-delivery-static'
const RENDERER = '@michaelthielemann/kestrel-renderer-nuxt'

interface ProjectShape {
  source: string
  modules: { use: string; config?: unknown }[]
  features: string[]
  problems?: { code: string; pipeline?: string; message: string }[]
  overrides?: Record<string, unknown>
  exclude?: string[]
  pipelines?: Record<string, PipelineEntry[]>
  triggers?: { event: string; pipeline: string }[]
}

function contextFor(shape: ProjectShape): RuleContext {
  const project: LoadedProject = {
    input: {
      config: { modules: [], triggers: shape.triggers ?? [], http: null },
      modules: {},
      pipelines: Object.entries({ ...shape.pipelines, ...shape.overrides }).map(([name, steps]) =>
        definePipeline({ name, steps: stepsOf(steps) }),
      ),
    },
    kind: 'kestrel-web',
    configFile: FILE,
    moduleFiles: new Map(),
    pipelineFiles: [{ file: FILE, pipelines: Object.keys(shape.overrides ?? {}) }],
    data: {
      presetProblems: shape.problems ?? [],
      presetOptions: {
        modules: shape.modules,
        features: shape.features,
        collections: { pages: { kind: 'multi', fields: { slug: {}, title: {}, body: {}, status: {} } } },
        ...(shape.overrides === undefined ? {} : { overrides: shape.overrides }),
        ...(shape.exclude === undefined ? {} : { exclude: shape.exclude }),
      },
    },
  }
  return {
    root: '/fake',
    scratch: '/fake',
    project,
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: (file) => (file === FILE ? shape.source : undefined),
    answers: new Map(),
  }
}

function patched(source: string, findings: readonly Finding[]): string {
  const edits = findings.flatMap((f) => (f.fix.kind === 'auto' ? f.fix.edits : []))
  const { text, conflicted } = applyEdits(source, edits)
  const unresolved = conflicted.filter(
    (c) => !edits.some((e) => e !== c && e.start <= c.start && e.end >= c.end && !conflicted.includes(e)),
  )
  expect(unresolved).toEqual([])
  return text
}

describe('a dependencies object that lacks maxAgeSeconds', () => {
  const bare = { render: 'background', rendererReadsDocument: true }
  const modules = (dependencies: unknown, ...more: { use: string; config?: unknown }[]) => [
    { use: RENDERER },
    { use: DELIVERY_STATIC, config: { dependencies } },
    ...more,
  ]

  it('warns and adds the key to a literal entry in kestrel.config.ts', async () => {
    const literal = `const modules = [{ use: "${DELIVERY_STATIC}", config: { dependencies: { render: "background", rendererReadsDocument: true } } }];\n`
    const findings = await deliveryDependenciesRule.check(
      contextFor({ source: literal, modules: modules(bare), features: ['delivery'] }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]?.severity).toBe('warning')
    expect(findings[0]?.fix.kind).toBe('auto')
    expect(findings[0]?.message).toContain('maxAgeSeconds')
    expect(findings[0]?.suggestion).toContain('86400')
    expect(patched(literal, findings)).toContain(
      'dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds: 86400 }',
    )
  })

  it('takes a value the project set, null included, as its choice', async () => {
    for (const maxAgeSeconds of [null, 3600]) {
      const literal = `const modules = [{ use: "${DELIVERY_STATIC}", config: { dependencies: { render: "background", rendererReadsDocument: true, maxAgeSeconds: ${String(maxAgeSeconds)} } } }];\n`
      expect(
        await deliveryDependenciesRule.check(
          contextFor({ source: literal, modules: modules({ ...bare, maxAgeSeconds }), features: ['delivery'] }),
        ),
      ).toEqual([])
    }
  })

  it('asks for the key in the overrides when presetModuleConfig() builds the entry', async () => {
    const source = `const presetModules = presetModuleConfig({ dataDir, overrides: { "${DELIVERY_STATIC}": { dependencies: { render: "background", rendererReadsDocument: true } } } });\n`
    const findings = await deliveryDependenciesRule.check(
      contextFor({ source, modules: modules(bare), features: ['delivery'] }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]?.severity).toBe('warning')
    expect(findings[0]?.fix.kind).toBe('manual')
    expect(findings[0]?.suggestion).toContain('add maxAgeSeconds: 86400 to your dependencies object')
    expect(findings[0]?.suggestion).toContain('maxAgeSeconds: null')
  })

  it('reports the missing key next to a render mode problem, which the preset problem rule carries', async () => {
    const literal = `const modules = [{ use: "${DELIVERY_STATIC}", config: { dependencies: { render: "background", rendererReadsDocument: true } } }];\n`
    const findings = await deliveryDependenciesRule.check(
      contextFor({
        source: literal,
        modules: modules(bare, { use: QUEUE }),
        features: ['delivery', 'eventsQueue'],
        problems: [{ code: 'preset/render-mode-needs-events', message: 'needs events' }],
      }),
    )
    expect(findings).toHaveLength(1)
    expect(findings[0]?.severity).toBe('warning')
  })

  it('says nothing without a dependencies object, without delivery-static or without renderer-nuxt', async () => {
    const source = `const modules = [{ use: "${DELIVERY_STATIC}", config: {} }];\n`
    expect(
      await deliveryDependenciesRule.check(
        contextFor({
          source,
          modules: [{ use: RENDERER }, { use: DELIVERY_STATIC, config: {} }],
          features: ['delivery'],
        }),
      ),
    ).toEqual([])
    expect(
      await deliveryDependenciesRule.check(
        contextFor({
          source,
          modules: [{ use: DELIVERY_STATIC, config: { dependencies: bare } }],
          features: ['delivery'],
        }),
      ),
    ).toEqual([])
    expect(
      await deliveryDependenciesRule.check(contextFor({ source, modules: [{ use: RENDERER }], features: [] })),
    ).toEqual([])
  })
})
