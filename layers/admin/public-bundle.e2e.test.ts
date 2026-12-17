import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

const ENABLED = process.env.KESTREL_BUNDLE_E2E === '1'
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const PLAYGROUND = join(REPO_ROOT, 'playground')
const OUTPUT = join(PLAYGROUND, '.output')
const BUILD_TIMEOUT_MS = 600_000
const ADMIN_MARKERS = ['data-reka', 'ui-field', 'field-media']

interface Resource {
  file: string
  resourceType?: string
}

interface Dependencies {
  preload: Record<string, Resource>
  styles: Record<string, Resource>
}

interface Precomputed {
  entrypoints: string[]
  dependencies: Record<string, Dependencies>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPrecomputed(value: unknown): value is Precomputed {
  return isRecord(value) && Array.isArray(value.entrypoints) && isRecord(value.dependencies)
}

function productionEnv(): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST') && name !== 'TEST' && name !== 'NODE_ENV'))
  return { ...env, NODE_ENV: 'production' }
}

async function precomputed(): Promise<Precomputed> {
  const loaded: unknown = await import(pathToFileURL(join(OUTPUT, 'server', 'chunks', 'virtual', 'precomputed.mjs')).href)
  const value = isRecord(loaded) ? loaded.default : undefined
  if (!isPrecomputed(value)) throw new Error('expected the precomputed client manifest of the build')
  return value
}

async function entryDependencies(): Promise<Dependencies> {
  const manifest = await precomputed()
  const entry = manifest.entrypoints[0]
  const dependencies = entry === undefined ? undefined : manifest.dependencies[entry]
  if (dependencies === undefined) throw new Error('expected the build to have an entry')
  return dependencies
}

const asset = (file: string) => readFileSync(join(OUTPUT, 'public', '_nuxt', file), 'utf8')

describe.skipIf(!ENABLED)('the public entry of a playground build', () => {
  beforeAll(() => {
    const built = spawnSync('pnpm', ['build'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: productionEnv() })
    if (built.status !== 0) throw new Error(`nuxt build failed\n${built.stdout}\n${built.stderr}`)
  }, BUILD_TIMEOUT_MS)

  it('is built from a playground that registers a field component of its own', () => {
    expect(readFileSync(join(PLAYGROUND, 'app', 'plugins', 'kestrel-field-types.ts'), 'utf8')).toContain('registerFieldComponent(')
  })

  it('loads no admin field, admin stylesheet or reka-ui in the browser', async () => {
    const dependencies = await entryDependencies()
    expect(Object.values(dependencies.styles).map((style) => style.file).filter((file) => !file.startsWith('entry.'))).toEqual([])
    const scripts = Object.values(dependencies.preload).filter((resource) => resource.resourceType === 'script')
    expect(scripts.length).toBeGreaterThan(0)
    const code = scripts.map((script) => asset(script.file)).join('\n')
    for (const marker of ADMIN_MARKERS) expect(code.includes(marker), marker).toBe(false)
  })

  it('renders no admin component and no reka-ui on the server', () => {
    const entry = readFileSync(join(OUTPUT, 'server', 'chunks', 'virtual', 'entry.mjs'), 'utf8')
    expect(entry.match(/layers\/admin\/app\/components\/[\w/]+\.vue/g) ?? []).toEqual([])
    expect(entry.includes('reka-ui')).toBe(false)
  })
})
