import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

const ENABLED = process.env.KESTREL_BUNDLE_E2E === '1'
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const PLAYGROUND = join(REPO_ROOT, 'playground')
const OUTPUT = join(PLAYGROUND, '.output')
const BUILD_TIMEOUT_MS = 600_000
const ADMIN_MARKERS = ['data-reka', 'ui-field', 'field-media']

const PUBLIC_MODULES = ['../../layers/public/app/layouts/default.vue', '../../layers/public/app/pages/[...slug].vue']
const ADMIN_SOURCE = /^\.\.\/\.\.\/layers\/admin\/app\/|^components\/ColorField\.vue$/

interface Resource {
  file: string
  resourceType?: string
  prefetch?: boolean
}

interface Dependencies {
  scripts: Record<string, Resource>
  preload: Record<string, Resource>
  styles: Record<string, Resource>
  prefetch: Record<string, Resource>
}

interface Precomputed {
  entrypoints: string[]
  dependencies: Record<string, Dependencies>
  modules: Record<string, { dynamicImports?: string[] }>
}

interface ManifestChunk {
  file: string
  src?: string
  prefetch?: boolean
  imports?: string[]
  css?: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPrecomputed(value: unknown): value is Precomputed {
  return isRecord(value) && Array.isArray(value.entrypoints) && isRecord(value.dependencies) && isRecord(value.modules)
}

function isManifest(value: unknown): value is Record<string, ManifestChunk> {
  return isRecord(value) && Object.values(value).every((chunk) => isRecord(chunk) && typeof chunk.file === 'string')
}

function productionEnv(): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith('VITEST') && name !== 'TEST' && name !== 'NODE_ENV',
    ),
  )
  return { ...env, NODE_ENV: 'production' }
}

async function precomputed(): Promise<Precomputed> {
  const loaded: unknown = await import(
    pathToFileURL(join(OUTPUT, 'server', 'chunks', 'virtual', 'precomputed.mjs')).href
  )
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

async function clientManifest(): Promise<Record<string, ManifestChunk>> {
  const candidates = [join(PLAYGROUND, '.nuxt'), join(PLAYGROUND, 'node_modules', '.cache', 'nuxt', '.nuxt')]
    .map((dir) => join(dir, 'dist', 'server', 'client.manifest.mjs'))
    .filter((file) => existsSync(file))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  if (candidates[0] === undefined) throw new Error('expected the client manifest of the build')
  const loaded: unknown = await import(pathToFileURL(candidates[0]).href)
  const value = isRecord(loaded) ? loaded.default : undefined
  if (!isManifest(value)) throw new Error('expected the client manifest of the build')
  return value
}

function adminOnlyKeys(manifest: Record<string, ManifestChunk>): Set<string> {
  const admin = new Set(Object.keys(manifest).filter((key) => ADMIN_SOURCE.test(key)))
  for (let grew = true; grew;) {
    grew = false
    for (const key of Object.keys(manifest)) {
      if (admin.has(key) || !key.startsWith('_')) continue
      const importers = Object.keys(manifest).filter((other) => manifest[other]?.imports?.includes(key))
      if (importers.length > 0 && importers.every((importer) => admin.has(importer))) {
        admin.add(key)
        grew = true
      }
    }
  }
  for (const key of [...admin]) for (const css of manifest[key]?.css ?? []) admin.add(css)
  return admin
}

function prefetchedFiles(manifest: Precomputed, rendered: string[]): string[] {
  const loaded = new Set(
    rendered.flatMap((id) =>
      [
        ...Object.values(manifest.dependencies[id]?.preload ?? {}),
        ...Object.values(manifest.dependencies[id]?.styles ?? {}),
      ].map((resource) => resource.file),
    ),
  )
  const files = new Set<string>()
  for (const id of rendered) {
    const sources = [manifest.dependencies[id]?.prefetch ?? {}]
    for (const dynamic of manifest.modules[id]?.dynamicImports ?? []) {
      const dependencies = manifest.dependencies[dynamic]
      if (dependencies) sources.push(dependencies.scripts, dependencies.styles, dependencies.preload)
    }
    for (const source of sources)
      for (const resource of Object.values(source))
        if (resource.prefetch && !loaded.has(resource.file)) files.add(resource.file)
  }
  return [...files]
}

const asset = (file: string) => readFileSync(join(OUTPUT, 'public', '_nuxt', file), 'utf8')

describe.skipIf(!ENABLED)('the public entry of a playground build', () => {
  beforeAll(() => {
    const built = spawnSync('pnpm', ['build'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: productionEnv(),
    })
    if (built.status !== 0) throw new Error(`nuxt build failed\n${built.stdout}\n${built.stderr}`)
  }, BUILD_TIMEOUT_MS)

  it('is built from a playground that registers a field component of its own', () => {
    expect(readFileSync(join(PLAYGROUND, 'app', 'plugins', 'kestrel-field-types.ts'), 'utf8')).toContain(
      'registerFieldComponent(',
    )
  })

  it('loads no admin field, admin stylesheet or reka-ui in the browser', async () => {
    const dependencies = await entryDependencies()
    expect(
      Object.values(dependencies.styles)
        .map((style) => style.file)
        .filter((file) => !file.startsWith('entry.')),
    ).toEqual([])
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

  it('turns prefetch off for every chunk only the admin reaches, shared chunks included', async () => {
    const manifest = await clientManifest()
    const admin = adminOnlyKeys(manifest)
    expect([...admin].filter((key) => key.startsWith('_')).length).toBeGreaterThan(0)
    expect([...admin].filter((key) => manifest[key]?.prefetch !== false)).toEqual([])
  })

  it('prefetches neither the check of very long texts nor the HTML parser it reads them with', async () => {
    const manifest = await clientManifest()
    const check = Object.keys(manifest).filter((key) => key.endsWith('/layers/public/app/utils/markup-limits.ts'))
    expect(check).toHaveLength(1)
    const loaded = [...check, ...check.flatMap((key) => manifest[key]?.imports ?? [])]
    expect(loaded.length).toBeGreaterThan(1)
    expect(loaded.filter((key) => manifest[key]?.prefetch !== false)).toEqual([])
  })

  it('prefetches no admin chunk from a public page and keeps the public ones', async () => {
    const manifest = await clientManifest()
    const adminFiles = new Set([...adminOnlyKeys(manifest)].map((key) => manifest[key]?.file))
    const computed = await precomputed()
    const prefetched = prefetchedFiles(computed, [...computed.entrypoints, ...PUBLIC_MODULES])
    expect(prefetched.filter((file) => adminFiles.has(file))).toEqual([])
    expect(prefetchedFiles(computed, computed.entrypoints)).toContain(
      manifest['../../layers/public/app/layouts/default.vue']?.file,
    )
  })
})
