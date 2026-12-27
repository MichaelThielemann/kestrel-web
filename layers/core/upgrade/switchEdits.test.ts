import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { LoadedProject, RuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { layerIdempotentPipelines, layerSwitchEdits } from './switchEdits'

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return { ...actual, existsSync: vi.fn(actual.existsSync) }
})

const MODEL_FILE = '/fake/shared/model.ts'
const MODEL_SOURCE = `export const features = ["references"] as const satisfies readonly Feature[];\n`
const CONFIG_FILE = '/fake/kestrel.config.ts'

function contextFor(options: {
  files?: Record<string, string>
  existingFiles?: string[]
  features?: string[]
  configModules?: Array<{ use: string }>
}): RuleContext {
  const files = new Map<string, string>([[MODEL_FILE, MODEL_SOURCE], ...Object.entries(options.files ?? {})])
  vi.mocked(existsSync).mockImplementation((p) => (options.existingFiles ?? []).includes(String(p)))
  return {
    root: '/fake',
    scratch: '/fake',
    project: {
      input: { config: { modules: options.configModules ?? [], triggers: [], http: null }, modules: {}, pipelines: [] },
      kind: 'kestrel-web',
      configFile: CONFIG_FILE,
      moduleFiles: new Map(),
      pipelineFiles: [],
      data: { presetProblems: [], presetOptions: { modules: [], features: options.features ?? [], collections: {} } },
    },
    bootCheck: { errors: [], warnings: [], notChecked: [] },
    readFile: (file) => files.get(file),
    answers: new Map(),
  }
}

describe('layerSwitchEdits', () => {
  it("adds eventsQueue to shared/model.ts's features array, no blockers, on a plain project", async () => {
    const result = await layerSwitchEdits(contextFor({}), [])
    expect(result.blockers).toEqual([])
    const edits = result.parts["shared/model.ts's features array"]
    expect(edits).toHaveLength(1)
    const edit = edits![0]!
    const patched = MODEL_SOURCE.slice(0, edit.start) + edit.text + MODEL_SOURCE.slice(edit.end)
    expect(patched).toContain('"eventsQueue"')
  })

  it('blocks on a generic serverless marker file', async () => {
    const result = await layerSwitchEdits(contextFor({ existingFiles: ['/fake/vercel.json'] }), [])
    expect(result.blockers.some((b) => b.includes('vercel.json'))).toBe(true)
  })

  it('blocks on nitro.preset in nuxt.config.ts', async () => {
    const result = await layerSwitchEdits(
      contextFor({
        files: { '/fake/nuxt.config.ts': 'export default defineNuxtConfig({ nitro: { preset: "vercel" } });\n' },
      }),
      [],
    )
    expect(result.blockers.some((b) => b.includes('vercel'))).toBe(true)
  })

  it('blocks on NITRO_PRESET in a package.json script', async () => {
    const result = await layerSwitchEdits(
      contextFor({
        files: { '/fake/package.json': JSON.stringify({ scripts: { build: 'NITRO_PRESET=vercel nuxt build' } }) },
      }),
      [],
    )
    expect(result.blockers.some((b) => b.includes('NITRO_PRESET'))).toBe(true)
  })

  describe('the deployment presets that block the queue offer', () => {
    const NUXT = '/fake/nuxt.config.ts'
    const PACKAGE = '/fake/package.json'
    const DOCKERFILE = '/fake/Dockerfile'
    const nuxtWith = (...presets: string[]) =>
      `export default defineNuxtConfig({ nitro: { preset: "${presets[0]}" }, $production: { nitro: { preset: "${presets[1] ?? presets[0]}" } } });\n`
    const scriptWith = (script: string) => JSON.stringify({ scripts: { build: script } })
    const blockers = async (files: Record<string, string>) =>
      (await layerSwitchEdits(contextFor({ files }), [])).blockers

    it('blocks on a short-lived preset and not on a long-lived one in nuxt.config.ts', async () => {
      expect(
        (await blockers({ [NUXT]: 'export default defineNuxtConfig({ nitro: { preset: "vercel" } });\n' })).some((b) =>
          b.includes('nitro.preset ("vercel")'),
        ),
      ).toBe(true)
      expect(
        await blockers({ [NUXT]: 'export default defineNuxtConfig({ nitro: { preset: "node-server" } });\n' }),
      ).toEqual([])
      for (const preset of ['node', 'node-cluster', 'bun', 'deno-server']) {
        expect(
          await blockers({ [NUXT]: `export default defineNuxtConfig({ nitro: { preset: "${preset}" } });\n` }),
        ).toEqual([])
      }
    })

    it('blocks on a computed preset, and on a short-lived one under $production next to a long-lived one', async () => {
      expect(
        (
          await blockers({ [NUXT]: 'export default defineNuxtConfig({ nitro: { preset: process.env.PRESET } });\n' })
        ).some((b) => b.includes('(computed)')),
      ).toBe(true)
      const mixed = await blockers({ [NUXT]: nuxtWith('node-server', 'vercel') })
      expect(mixed.some((b) => b.includes('nitro.preset ("vercel")'))).toBe(true)
      expect(await blockers({ [NUXT]: nuxtWith('node-server', 'bun') })).toEqual([])
    })

    it('checks every NITRO_PRESET of a package.json script', async () => {
      expect(await blockers({ [PACKAGE]: scriptWith('NITRO_PRESET=node-server nuxt build') })).toEqual([])
      expect(
        (await blockers({ [PACKAGE]: scriptWith('NITRO_PRESET=vercel nuxt build') })).some((b) =>
          b.includes('NITRO_PRESET'),
        ),
      ).toBe(true)
      expect(
        (
          await blockers({
            [PACKAGE]: scriptWith('NITRO_PRESET=node-server nuxt build && NITRO_PRESET=vercel nuxt build'),
          })
        ).some((b) => b.includes('NITRO_PRESET')),
      ).toBe(true)
      expect(
        (await blockers({ [PACKAGE]: scriptWith('NITRO_PRESET=$PRESET nuxt build') })).some((b) =>
          b.includes('NITRO_PRESET'),
        ),
      ).toBe(true)
      expect(
        (await blockers({ [PACKAGE]: scriptWith('echo $NITRO_PRESET') })).some((b) => b.includes('NITRO_PRESET')),
      ).toBe(true)
    })

    it('checks every NITRO_PRESET of the Dockerfile, in both ENV forms', async () => {
      expect(await blockers({ [DOCKERFILE]: 'FROM node:22\nENV NITRO_PRESET node-server\n' })).toEqual([])
      expect(await blockers({ [DOCKERFILE]: 'FROM node:22\nENV NITRO_PRESET="node-server"\n' })).toEqual([])
      expect(
        (await blockers({ [DOCKERFILE]: 'FROM node:22\nENV NITRO_PRESET vercel\n' })).some((b) =>
          b.includes('"Dockerfile"'),
        ),
      ).toBe(true)
      expect(
        (await blockers({ [DOCKERFILE]: 'FROM node:22\nARG NITRO_PRESET\nRUN nuxt build\n' })).some((b) =>
          b.includes('"Dockerfile"'),
        ),
      ).toBe(true)
      expect(
        (await blockers({ [DOCKERFILE]: 'ENV NITRO_PRESET node-server\nRUN NITRO_PRESET=vercel nuxt build\n' })).some(
          (b) => b.includes('"Dockerfile"'),
        ),
      ).toBe(true)
    })

    it('resolves a $NAME or ${NAME} against a literal ARG or ENV of the same file, and blocks when none resolves it', async () => {
      const docker = (body: string) => ({ [DOCKERFILE]: `FROM node:22\n${body}\n` })
      expect(await blockers(docker('ARG NITRO_PRESET=node-server\nENV NITRO_PRESET=$NITRO_PRESET'))).toEqual([])
      expect(
        await blockers(docker('ARG PRESET=node-server\nENV NITRO_PRESET=${PRESET}\nRUN echo $NITRO_PRESET')),
      ).toEqual([])
      expect(await blockers(docker('ENV PRESET node-server\nENV NITRO_PRESET=$PRESET'))).toEqual([])
      expect((await blockers(docker('ENV NITRO_PRESET=$NITRO_PRESET'))).some((b) => b.includes('"Dockerfile"'))).toBe(
        true,
      )
      expect(
        (await blockers(docker('ARG PRESET=vercel\nENV NITRO_PRESET=$PRESET'))).some((b) => b.includes('"Dockerfile"')),
      ).toBe(true)
      expect(
        (await blockers(docker('ARG PRESET=node-server\nARG PRESET=vercel\nENV NITRO_PRESET=$PRESET'))).some((b) =>
          b.includes('"Dockerfile"'),
        ),
      ).toBe(true)
      expect(
        (await blockers(docker('ARG PRESET\nENV NITRO_PRESET=$PRESET'))).some((b) => b.includes('"Dockerfile"')),
      ).toBe(true)
      expect(
        (await blockers(docker('ARG PRESET=node-server\nENV NITRO_PRESET=${PRESET:-vercel}'))).some((b) =>
          b.includes('"Dockerfile"'),
        ),
      ).toBe(true)
      expect(
        (
          await blockers(
            docker('ARG NITRO_PRESET=node-server\nENV NITRO_PRESET=$NITRO_PRESET\nRUN NITRO_PRESET=vercel nuxt build'),
          )
        ).some((b) => b.includes('"Dockerfile"')),
      ).toBe(true)
    })

    it('resolves a variable of a package.json script the same way', async () => {
      expect(await blockers({ [PACKAGE]: scriptWith('PRESET=node-server NITRO_PRESET=$PRESET nuxt build') })).toEqual(
        [],
      )
      expect(
        (await blockers({ [PACKAGE]: scriptWith('PRESET=vercel NITRO_PRESET=$PRESET nuxt build') })).some((b) =>
          b.includes('NITRO_PRESET'),
        ),
      ).toBe(true)
    })

    it('also reads a Containerfile and the Dockerfile or Containerfile of a docker/ folder', async () => {
      for (const file of ['/fake/Containerfile', '/fake/docker/Dockerfile', '/fake/docker/Containerfile']) {
        const name = file.slice('/fake/'.length)
        expect((await blockers({ [file]: 'ENV NITRO_PRESET vercel\n' })).some((b) => b.includes(`"${name}"`))).toBe(
          true,
        )
        expect(await blockers({ [file]: 'ENV NITRO_PRESET node-server\n' })).toEqual([])
      }
    })

    it('reads the Dockerfile even when a .envrc or another .env* file sits next to it', async () => {
      const result = await blockers({
        '/fake/.envrc': 'export FOO=1\n',
        '/fake/.env-local': 'FOO=1\n',
        [DOCKERFILE]: 'ENV NITRO_PRESET vercel\n',
      })
      expect(result.some((b) => b.includes('"Dockerfile"'))).toBe(true)
    })
  })

  it("replaces a hand-written events-direct entry with events-queue and the caller's own relayPipelines answer", async () => {
    const source = `import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";\nexport default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(contextFor({ files: { [CONFIG_FILE]: source }, features: ['delivery'] }), [
      'updatePage',
    ])
    const edits = result.parts["kestrel.config.ts's hand-written events-direct entry"]
    expect(edits).toHaveLength(1)
    const edit = edits![0]!
    const patched = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
    expect(patched).toContain('"@michaelthielemann/kestrel-events-queue"')
    expect(patched).not.toContain('kestrel-events-direct')
    expect(patched).toMatch(/relayPipelines:\s*\["updatePage"\]/)
  })

  it('writes an empty relayPipelines when the answer is empty, regardless of features', async () => {
    const source = `import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";\nexport default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(contextFor({ files: { [CONFIG_FILE]: source }, features: ['delivery'] }), [])
    const edits = result.parts["kestrel.config.ts's hand-written events-direct entry"]
    const edit = edits![0]!
    const patched = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
    expect(patched).toMatch(/relayPipelines:\s*\[\]/)
  })

  it('does not add a hand-written-module-list part at all when events-direct is not named literally', async () => {
    const result = await layerSwitchEdits(contextFor({}), [])
    expect(result.parts).not.toHaveProperty("kestrel.config.ts's hand-written events-direct entry")
  })

  it('skips the literal replacement when a delivery module is already registered twice, keeping only the features edit', async () => {
    const source = `import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";\nconst presetModules = presetModuleConfig({});\nconst modules = [...presetModules, { use: "@michaelthielemann/kestrel-events-direct", config: {} }];\nexport default defineConfig({ modules, triggers: [], http: null });\n`
    const result = await layerSwitchEdits(
      contextFor({
        files: { [CONFIG_FILE]: source },
        features: ['delivery'],
        configModules: [
          { use: '@michaelthielemann/kestrel-events-direct' },
          { use: '@michaelthielemann/kestrel-events-direct' },
        ],
      }),
      ['updatePage'],
    )
    expect(result.parts).not.toHaveProperty("kestrel.config.ts's hand-written events-direct entry")
    expect(result.parts["shared/model.ts's features array"]).toHaveLength(1)
  })

  it('still replaces the literal when only one delivery module is currently registered', async () => {
    const source = `import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";\nexport default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(
      contextFor({
        files: { [CONFIG_FILE]: source },
        configModules: [{ use: '@michaelthielemann/kestrel-events-direct' }],
      }),
      ['updatePage'],
    )
    expect(result.parts["kestrel.config.ts's hand-written events-direct entry"]).toHaveLength(1)
  })

  it('also replaces the literal when the module list is its own const modules = [...], not an inline array', async () => {
    const source = `import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";\nconst modules = [{ use: "@michaelthielemann/kestrel-events-direct" }];\nexport default defineConfig({ modules, triggers: [], http: null });\n`
    const result = await layerSwitchEdits(
      contextFor({
        files: { [CONFIG_FILE]: source },
        configModules: [{ use: '@michaelthielemann/kestrel-events-direct' }],
      }),
      ['updatePage'],
    )
    const edits = result.parts["kestrel.config.ts's hand-written events-direct entry"]
    expect(edits).toHaveLength(1)
    const patched = source.slice(0, edits![0]!.start) + edits![0]!.text + source.slice(edits![0]!.end)
    expect(patched).toContain('@michaelthielemann/kestrel-events-queue')
    expect(patched).not.toContain('kestrel-events-direct')
  })

  it('gives the replacing events-queue entry the lanes and delays its features need once it runs on the queue', async () => {
    const source = `import { defineConfig } from "@michaelthielemann/kestrel/defineConfig";\nexport default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(
      contextFor({ files: { [CONFIG_FILE]: source }, features: ['delivery', 'images'] }),
      ['publishPage', 'unpublishPage'],
    )
    const edit = result.parts["kestrel.config.ts's hand-written events-direct entry"]![0]!
    const patched = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
    expect(patched).toMatch(
      /lanes:\s*\{\s*pages:\s*\["republishOutput",\s*"refreshLlms"\],\s*indexes:\s*\["refreshIndexes"\],\s*variants:\s*\["generateImageVariants"\]\s*\},\s*delayMs:\s*\{\s*refreshIndexes:\s*1000,\s*refreshLlms:\s*3000\s*\}/,
    )
  })

  it('switches a literal delivery-static entry to queue renders, as a part of its own', async () => {
    const source = `export default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }, { use: "@michaelthielemann/kestrel-delivery-static", config: { types: { pages: {} }, dependencies: { render: "background", rendererReadsDocument: true } } }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(contextFor({ files: { [CONFIG_FILE]: source }, features: ['delivery'] }), [])
    const edits = result.parts["kestrel.config.ts's delivery-static render mode"]
    expect(edits).toHaveLength(1)
    const edit = edits![0]!
    const patched = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
    expect(patched).toContain('dependencies: { render: "events", rendererReadsDocument: true }')
  })

  it('adds queue renders to a literal delivery-static entry without dependencies', async () => {
    const source = `export default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }, { use: "@michaelthielemann/kestrel-delivery-static", config: { types: { pages: {} } } }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(contextFor({ files: { [CONFIG_FILE]: source }, features: ['delivery'] }), [])
    const edit = result.parts["kestrel.config.ts's delivery-static render mode"]![0]!
    const patched = source.slice(0, edit.start) + edit.text + source.slice(edit.end)
    expect(patched).toContain(
      'config: { types: { pages: {} }, dependencies: { render: "events", rendererReadsDocument: true, maxAgeSeconds: 86400, maxAttempts: 5, backoffSeconds: [5, 30, 120, 600] } }',
    )
    expect(source.slice(edit.start, edit.end)).toBe('{ types: { pages: {} } }')
  })

  it('adds no delivery-static part when the entry is not a literal in the config', async () => {
    const result = await layerSwitchEdits(contextFor({}), [])
    expect(result.parts).not.toHaveProperty("kestrel.config.ts's delivery-static render mode")
  })

  it('adds no delivery-static part when presetModuleConfig() overrides name the module, or its render already runs on the queue', async () => {
    const overridden = `const modules = presetModuleConfig({ overrides: { "@michaelthielemann/kestrel-delivery-static": { dependencies: { maxAgeSeconds: 3600 } } } });\nconst all = [...modules, { use: "@michaelthielemann/kestrel-events-direct" }];\n`
    expect((await layerSwitchEdits(contextFor({ files: { [CONFIG_FILE]: overridden } }), [])).parts).not.toHaveProperty(
      "kestrel.config.ts's delivery-static render mode",
    )
    const queued = `const modules = [{ use: "@michaelthielemann/kestrel-delivery-static", config: { dependencies: { render: "events" } } }];\n`
    expect((await layerSwitchEdits(contextFor({ files: { [CONFIG_FILE]: queued } }), [])).parts).not.toHaveProperty(
      "kestrel.config.ts's delivery-static render mode",
    )
  })

  it("never edits package.json itself: the engine's own offer/event-queue swaps the events-direct/events-queue dependency there instead, and skips its own swap only when a plugin's edits already touch that file", async () => {
    const source = `export default defineConfig({ modules: [{ use: "@michaelthielemann/kestrel-events-direct" }, { use: "@michaelthielemann/kestrel-delivery-static", config: { types: { pages: {} } } }], triggers: [], http: null });\n`
    const result = await layerSwitchEdits(
      contextFor({ files: { [CONFIG_FILE]: source }, features: ['delivery', 'images'] }),
      ['publishPage', 'unpublishPage'],
    )
    const allEdits = Object.values(result.parts).flatMap((edits) => edits ?? [])
    expect(allEdits.length).toBeGreaterThan(0)
    expect(allEdits.some((edit) => edit.file === join('/fake', 'package.json'))).toBe(false)
  })
})

function projectWith(data?: Record<string, unknown>): LoadedProject {
  return {
    input: { config: { modules: [], triggers: [], http: null }, modules: {}, pipelines: [] },
    kind: 'kestrel-web',
    configFile: CONFIG_FILE,
    moduleFiles: new Map(),
    pipelineFiles: [],
    data,
  }
}

const ALWAYS_IDEMPOTENT = [
  'republishOutput',
  'refreshIndexes',
  'refreshLlms',
  'pathsMovedRedirects',
  'refreshRedirects',
  'publishPage',
  'unpublishPage',
  'generateImageVariants',
  'auditAuth',
  'anonymizeAuditUser',
  'rebuildIndexesAfterMigrations',
  'auditContentDeletions',
  'auditMediaDeletions',
  'auditSettings',
  'auditRedirects',
  'auditRestore',
  'auditMigrations',
]

describe('layerIdempotentPipelines', () => {
  it("includes every pipeline the preset's own modules guarantee idempotent, plus each collection's dependents pipeline", () => {
    const project = projectWith({
      presetOptions: {
        modules: [],
        features: [],
        collections: { pages: { kind: 'multi', fields: {} }, posts: { kind: 'single', fields: {} } },
      },
    })
    expect(layerIdempotentPipelines(project)).toEqual(
      expect.arrayContaining([
        ...ALWAYS_IDEMPOTENT,
        'pageDependents',
        'postsDependents',
        'settingsDependents',
        'mediaDependents',
      ]),
    )
  })

  it('still returns the static list and the always-composed settings/media dependents when there is no preset data at all', () => {
    const result = layerIdempotentPipelines(projectWith(undefined))
    expect(result).toEqual(expect.arrayContaining([...ALWAYS_IDEMPOTENT, 'settingsDependents', 'mediaDependents']))
    expect(result).not.toContain('pageDependents')
  })
})
