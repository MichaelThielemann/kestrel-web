import { spawn, spawnSync } from 'node:child_process'
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { tempDir } from '../../test-setup/temp-dir.ts'

const ENABLED = process.env.KESTREL_CREATE_E2E === '1'
const PORT = Number(process.env.KESTREL_CREATE_E2E_PORT ?? 3018)
const BASE_URL = `http://localhost:${PORT}`
const PASSWORD = 'scaffolded-passphrase'
const BOOT_TIMEOUT_MS = 300_000
const TEST_TIMEOUT_MS = 1_800_000

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const RENDERER_ROOT = join(REPO_ROOT, 'packages', 'renderer-nuxt')
const CLI = fileURLToPath(new URL('./index.mjs', import.meta.url))
const RENDERER_PACKAGE = '@michaelthielemann/kestrel-renderer-nuxt'
const EXPORT_TIMEOUT_MS = 120_000

let workspace: string | null = null
let server: ReturnType<typeof spawn> | null = null

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed with ${String(result.status)}\n${result.stdout ?? ''}\n${result.stderr ?? ''}`,
    )
  }
  return result.stdout
}

async function waitFor(what: string, check: () => Promise<boolean>, timeoutMs: number, logPath: string) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  let log: string
  try {
    log = readFileSync(logPath, 'utf8').split('\n').slice(-40).join('\n')
  } catch {
    log = '(no output)'
  }
  throw new Error(`${what} did not happen in time\n${log}`)
}

function packedTarball(directory: string, prefix: string): string {
  const matches = readdirSync(directory).filter((entry) => entry.startsWith(prefix) && entry.endsWith('.tgz'))
  expect(matches, `one ${prefix} tarball in ${directory}`).toHaveLength(1)
  return join(directory, String(matches[0]))
}

function pointRendererAtTarball(project: string, tarball: string) {
  const path = join(project, 'pnpm-workspace.yaml')
  const source = readFileSync(path, 'utf8')
  expect(source).toMatch(/^overrides:\n/m)
  writeFileSync(path, source.replace(/^overrides:\n/m, `overrides:\n  "${RENDERER_PACKAGE}": "file:${tarball}"\n`))
}

function startServer(cwd: string, command: string, args: string[], env: NodeJS.ProcessEnv, logPath: string) {
  const log = openSync(logPath, 'w')
  server = spawn(command, args, { cwd, detached: true, stdio: ['ignore', log, log], env: { ...process.env, ...env } })
  closeSync(log)
}

async function answers(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).ok
  } catch {
    return false
  }
}

async function loginToken(password: string): Promise<string> {
  const login = await fetch(`${BASE_URL}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password }),
  })
  expect(login.status).toBe(200)
  const session = await login.json()
  const token = session.token ?? session.data?.token
  expect(typeof token).toBe('string')
  return String(token)
}

function stopServer() {
  const child = server
  server = null
  if (child?.pid === undefined) return
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    child.kill('SIGKILL')
  }
}

afterAll(() => {
  stopServer()
  if (workspace !== null) rmSync(workspace, { recursive: true, force: true })
})

describe.skipIf(!ENABLED)('a scaffolded project', () => {
  it(
    'installs, checks, builds, boots and lets the chosen admin publish a page into the export',
    async () => {
      workspace = tempDir('kestrel-create-')
      const project = join(workspace, 'my-site')
      const tarballs = join(workspace, 'tarballs')
      mkdirSync(tarballs)

      expect(existsSync(join(RENDERER_ROOT, 'dist', 'index.js')), 'the renderer is built (pnpm build:packages)').toBe(
        true,
      )
      run('pnpm', ['pack', '--pack-destination', tarballs], REPO_ROOT)
      run('pnpm', ['pack', '--pack-destination', tarballs], RENDERER_ROOT)
      const layer = packedTarball(tarballs, 'michaelthielemann-kestrel-web-')
      const renderer = packedTarball(tarballs, 'michaelthielemann-kestrel-renderer-nuxt-')

      run(
        process.execPath,
        [
          CLI,
          project,
          '--yes',
          '--pm',
          'pnpm',
          '--locales',
          'de,en',
          '--admin-user',
          'admin',
          '--admin-password',
          PASSWORD,
        ],
        workspace,
      )

      const manifestPath = join(project, 'package.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+/)
      if (process.platform !== 'win32') expect(statSync(join(project, '.env')).mode & 0o777).toBe(0o600)
      manifest.dependencies['@michaelthielemann/kestrel-web'] = `file:${layer}`
      writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
      pointRendererAtTarball(project, renderer)

      run('pnpm', ['install', '--no-frozen-lockfile'], project)
      run('pnpm', ['exec', 'nuxt', 'typecheck'], project)
      run('pnpm', ['run', 'check'], project)

      const ports = { PORT: String(PORT), NITRO_PORT: String(PORT), NUXT_PORT: String(PORT) }
      const devLog = join(workspace, 'dev-server.log')
      startServer(project, 'pnpm', ['exec', 'nuxt', 'dev'], ports, devLog)
      await waitFor('the dev server answering', () => answers(`${BASE_URL}/api/health`), BOOT_TIMEOUT_MS, devLog)

      const token = await loginToken(PASSWORD)
      const schema = await fetch(`${BASE_URL}/api/admin/schema`, { headers: { authorization: `Bearer ${token}` } })
      expect(schema.status).toBe(200)
      const model = await schema.json()
      expect(model.locales.all).toEqual(['de', 'en'])
      expect(model.collections.map((collection: { name: string }) => collection.name)).toContain('pages')

      const site = await fetch(`${BASE_URL}/`)
      expect(site.status).toBe(404)

      stopServer()

      run('pnpm', ['exec', 'nuxt', 'build'], project)
      const outputLog = join(workspace, 'output-server.log')
      startServer(
        project,
        process.execPath,
        ['--env-file=.env', '.output/server/index.mjs'],
        { ...ports, NUXT_PUBLIC_SITE_URL: BASE_URL },
        outputLog,
      )
      await waitFor('the built server answering', () => answers(`${BASE_URL}/api/health`), BOOT_TIMEOUT_MS, outputLog)

      const publisherToken = await loginToken(PASSWORD)
      const created = await fetch(`${BASE_URL}/api/pages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${publisherToken}` },
        body: JSON.stringify({
          locale: 'de',
          slug: 'home',
          title: 'Start',
          status: 'published',
          body: [{ id: 'intro', type: 'prose', props: { body: '<p>Willkommen</p>' } }],
        }),
      })
      expect(created.status, await created.clone().text()).toBeLessThan(300)

      const exported = join(project, 'data', 'blobs', 'site')
      await waitFor(
        'the published page and the sitemap reaching the export',
        async () => existsSync(join(exported, 'index.html')) && existsSync(join(exported, 'sitemap.xml')),
        EXPORT_TIMEOUT_MS,
        outputLog,
      )
      expect(readFileSync(join(exported, 'index.html'), 'utf8')).toContain('Willkommen')
      expect((await fetch(`${BASE_URL}/`)).status).toBe(200)

      stopServer()
    },
    TEST_TIMEOUT_MS,
  )
})
