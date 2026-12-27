import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tempDir } from '../../test-setup/temp-dir.ts'

const ENABLED = process.env.KESTREL_BUNDLE_E2E === '1'
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const PLAYGROUND = join(REPO_ROOT, 'playground')
const LIBRARY_MARKER = 'MiniSearch: '
const BUILD_TIMEOUT_MS = 600_000
const SKIPPED = new Set(['node_modules', '.nuxt', '.output', 'data'])
const SEARCHING = new Set(['Search.vue', 'search-link.vue', 'TeamList.vue'])

function productionEnv(): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith('VITEST') && name !== 'TEST' && name !== 'NODE_ENV',
    ),
  )
  return { ...env, NODE_ENV: 'production' }
}

function build(directory: string): void {
  const built = spawnSync(join(REPO_ROOT, 'node_modules', '.bin', 'nuxt'), ['build', directory], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: productionEnv(),
  })
  if (built.status !== 0) throw new Error(`nuxt build failed\n${built.stdout}\n${built.stderr}`)
}

function filesHoldingTheLibrary(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .map((entry) => join(directory, entry))
    .filter((file) => statSync(file).isFile() && readFileSync(file).includes(LIBRARY_MARKER))
}

describe.skipIf(!ENABLED)('the site search library in a build', () => {
  let withoutSearch = ''

  beforeAll(() => {
    withoutSearch = tempDir('playground-without-search-', REPO_ROOT)
    cpSync(PLAYGROUND, withoutSearch, {
      recursive: true,
      filter: (source) => !SKIPPED.has(basename(source)) && !SEARCHING.has(basename(source)),
    })
    build(withoutSearch)
    build(PLAYGROUND)
  }, BUILD_TIMEOUT_MS)

  afterAll(() => {
    if (withoutSearch !== '') rmSync(withoutSearch, { recursive: true, force: true })
  })

  it('is absent from every file of a site that has no search', () => {
    expect(existsSync(join(withoutSearch, '.output', 'public', '_nuxt'))).toBe(true)
    expect(filesHoldingTheLibrary(join(withoutSearch, '.output'))).toEqual([])
  })

  it('is one browser chunk of its own for a site with the search block, fetched only when a search asks for it', async () => {
    const found = filesHoldingTheLibrary(join(PLAYGROUND, '.output'))
    expect(found).toHaveLength(1)
    expect(found[0]).toContain(join('public', '_nuxt'))
    const manifestFile = join(PLAYGROUND, '.output', 'server', 'chunks', 'virtual', 'precomputed.mjs')
    const loaded: unknown = await import(pathToFileURL(manifestFile).href)
    const text = JSON.stringify(loaded)
    const file = basename(found[0]!)
    expect(text).toContain(file)
    expect(text).not.toMatch(
      new RegExp(`"file":"${file}"[^}]*"(prefetch|preload)":true|"(prefetch|preload)":true[^}]*"file":"${file}"`),
    )
  })
})
