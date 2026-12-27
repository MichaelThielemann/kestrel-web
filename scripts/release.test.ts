import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { tempDir } from '../test-setup/temp-dir.ts'

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'release.mjs')

interface Outcome {
  code: number
  stdout: string
  stderr: string
}

interface Planned {
  tag: string
  packages: { name: string; version: string; file: string; integrity: string }[]
}

function run(args: string[], env: Record<string, string> = {}): Promise<Outcome> {
  return new Promise((done) => {
    execFile(process.execPath, [SCRIPT, ...args], { env: { ...process.env, ...env } }, (error, stdout, stderr) => {
      done({ code: error === null ? 0 : typeof error.code === 'number' ? error.code : 1, stdout, stderr })
    })
  })
}

let root: string
let out: string
let server: Server | undefined
let registryUrl = ''
const published = new Map<string, { integrity: string; file?: string }>()
const distTags = new Map<string, Record<string, string>>()
const failing = new Set<string>()

function writePackage(dir: string, manifest: Record<string, unknown>, source: string): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ files: ['index.js'], ...manifest }))
  writeFileSync(join(dir, 'index.js'), source)
}

beforeEach(async () => {
  root = tempDir('kestrel-web-release-root-')
  out = join(root, 'artifacts')
  published.clear()
  distTags.clear()
  for (const name of ['@example/layer', '@example/renderer', 'create-kestrel']) distTags.set(name, {})
  failing.clear()
  writePackage(root, { name: '@example/layer', version: '2.1.0' }, 'export default 1;\n')
  writePackage(
    join(root, 'packages', 'renderer-nuxt'),
    { name: '@example/renderer', version: '2.1.0' },
    'export default 2;\n',
  )
  writePackage(
    join(root, 'packages', 'create-kestrel'),
    { name: 'create-kestrel', version: '5.1.0' },
    'export default 3;\n',
  )
  server = createServer((request, response) => {
    const path = decodeURIComponent(request.url ?? '').replace(/^\//, '')
    if (path.startsWith('tarballs/')) {
      const entry = [...published.values()].find(
        (candidate) => candidate.file !== undefined && path === `tarballs/${candidate.file.split('/').at(-1) ?? ''}`,
      )
      if (entry?.file === undefined) response.writeHead(404).end()
      else response.writeHead(200).end(readFileSync(entry.file))
      return
    }
    if (failing.has(path)) {
      response.writeHead(500).end('{}')
      return
    }
    const tagged = distTags.get(path)
    if (tagged !== undefined) {
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ 'dist-tags': tagged }))
      return
    }
    const entry = published.get(path)
    if (entry === undefined) {
      response.writeHead(404).end('{}')
      return
    }
    const tarball = entry.file === undefined ? '' : `${registryUrl}/tarballs/${entry.file.split('/').at(-1) ?? ''}`
    response
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify({ dist: { integrity: entry.integrity, tarball } }))
  })
  await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done))
  const address = server.address()
  registryUrl = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
})

afterEach(async () => {
  rmSync(root, { recursive: true, force: true })
  if (server !== undefined) await new Promise((done) => server?.close(done))
  server = undefined
})

function planned(): Planned {
  const parsed: unknown = JSON.parse(readFileSync(join(out, 'release.json'), 'utf8'))
  if (typeof parsed !== 'object' || parsed === null || !('packages' in parsed) || !Array.isArray(parsed.packages))
    throw new Error('release.json has no packages')
  const packages = parsed.packages.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) throw new Error('bad entry')
    return {
      name: String(Reflect.get(entry, 'name')),
      version: String(Reflect.get(entry, 'version')),
      file: String(Reflect.get(entry, 'file')),
      integrity: String(Reflect.get(entry, 'integrity')),
    }
  })
  return { tag: String(Reflect.get(parsed, 'tag')), packages }
}

function plan(tag = 'v2.1.0'): Promise<Outcome> {
  return run(['plan', '--tag', tag, '--root', root, '--dir', out], { KESTREL_RELEASE_REGISTRY: registryUrl })
}

function publishDry(tag = 'v2.1.0', extra: string[] = []): Promise<Outcome> {
  return run(['publish', '--tag', tag, '--dir', out, '--dry-run', ...extra], { KESTREL_RELEASE_REGISTRY: registryUrl })
}

describe('release plan', () => {
  it('packs the layer and the renderer at the tag version, and create-kestrel when its version is new', async () => {
    const result = await plan()
    expect(result.stderr).toBe('')
    expect(result.code).toBe(0)
    expect(planned().packages.map((entry) => `${entry.name}@${entry.version}`)).toEqual([
      '@example/layer@2.1.0',
      '@example/renderer@2.1.0',
      'create-kestrel@5.1.0',
    ])
    expect(readFileSync(join(out, 'SHA512SUMS'), 'utf8').trim().split('\n')).toHaveLength(3)
  }, 60000)

  it('refuses a tag the layer or the renderer does not carry', async () => {
    writePackage(
      join(root, 'packages', 'renderer-nuxt'),
      { name: '@example/renderer', version: '2.0.9' },
      'export default 2;\n',
    )
    const result = await plan()
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('@example/renderer@2.0.9')
  }, 60000)

  it('leaves out an unchanged create-kestrel whose version is already on the registry', async () => {
    await plan()
    const kept = join(tempDir('kestrel-web-release-registry-'), 'create-kestrel-5.1.0.tgz')
    copyFileSync(join(out, 'create-kestrel-5.1.0.tgz'), kept)
    published.set('create-kestrel/5.1.0', { integrity: 'sha512-registry', file: kept })
    rmSync(out, { recursive: true, force: true })
    const result = await plan()
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('keep    create-kestrel@5.1.0')
    expect(planned().packages.map((entry) => entry.name)).toEqual(['@example/layer', '@example/renderer'])
    rmSync(dirname(kept), { recursive: true, force: true })
  }, 60000)

  it('refuses a create-kestrel whose version is on the registry with other content', async () => {
    await plan()
    const kept = join(tempDir('kestrel-web-release-registry-'), 'create-kestrel-5.1.0.tgz')
    copyFileSync(join(out, 'create-kestrel-5.1.0.tgz'), kept)
    published.set('create-kestrel/5.1.0', { integrity: 'sha512-registry', file: kept })
    writeFileSync(join(root, 'packages', 'create-kestrel', 'index.js'), 'export default 4;\n')
    const result = await plan()
    expect(result.code).toBe(1)
    expect(result.stderr).toContain(
      'create-kestrel@5.1.0 is on the registry with other content than this checkout: bump its version',
    )
    rmSync(dirname(kept), { recursive: true, force: true })
  }, 60000)
})

describe('release publish', () => {
  it('publishes every planned package that is not on the registry yet', async () => {
    await plan()
    const result = await publishDry()
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(
      'publish @example/layer@2.1.0 (dist-tag latest)\npublish @example/renderer@2.1.0 (dist-tag latest)\npublish create-kestrel@5.1.0 (dist-tag latest)\n',
    )
  }, 60000)

  it('fails before publishing anything when the last planned package is already on the registry with other content', async () => {
    await plan()
    published.set('create-kestrel/5.1.0', { integrity: 'sha512-other' })
    const result = await publishDry()
    expect(result.code).toBe(1)
    expect(result.stderr).toContain(
      'already on the registry with different content: create-kestrel@5.1.0; nothing of this release is published',
    )
    expect(result.stdout).toBe('')
  }, 60000)

  it('treats a version already published from this very artifact as done', async () => {
    await plan()
    const layer = planned().packages.find((entry) => entry.name === '@example/layer')
    published.set('@example/layer/2.1.0', { integrity: layer?.integrity ?? '' })
    const result = await publishDry()
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('done    @example/layer@2.1.0 (this artifact is already on the registry)\n')
  }, 60000)

  it('refuses artifacts that do not match their checksums or were built for another tag', async () => {
    await plan()
    expect((await publishDry('v2.1.1')).stderr).toContain('built for v2.1.0')
    writeFileSync(join(out, 'example-renderer-2.1.0.tgz'), 'not the packed file')
    const tampered = await publishDry()
    expect(tampered.code).toBe(1)
    expect(tampered.stderr).toContain('example-renderer-2.1.0.tgz does not match its recorded checksum')
  }, 60000)
})

describe('release publish registry existence', () => {
  it('refuses, naming the packages, when a package of the release does not exist on the registry, before anything is published and also in a dry run', async () => {
    await plan()
    distTags.delete('create-kestrel')
    const result = await publishDry()
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('not on the registry yet: create-kestrel;')
    expect(result.stderr).toContain('RELEASING.md')
    expect(result.stderr).toContain('nothing of this release is published')
    expect(result.stdout).toBe('')
  }, 60000)

  it('names every missing package at once', async () => {
    await plan()
    distTags.clear()
    const result = await publishDry()
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('not on the registry yet: @example/layer, @example/renderer, create-kestrel;')
  }, 60000)

  it('does not count a done package without a registry entry as missing', async () => {
    await plan()
    const layer = planned().packages.find((entry) => entry.name === '@example/layer')
    published.set('@example/layer/2.1.0', { integrity: layer?.integrity ?? '' })
    distTags.delete('@example/layer')
    const result = await publishDry()
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('done    @example/layer@2.1.0')
  }, 60000)
})

describe('release publish dist-tag', () => {
  function setVersions(version: string): void {
    for (const dir of [root, join(root, 'packages', 'renderer-nuxt')]) {
      const file = join(dir, 'package.json')
      const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'))
      writeFileSync(
        file,
        JSON.stringify({ ...(typeof manifest === 'object' && manifest !== null ? manifest : {}), version }),
      )
    }
  }

  async function publishDryAt(version: string, extra: string[] = []): Promise<Outcome> {
    setVersions(version)
    expect((await plan(`v${version}`)).code).toBe(0)
    return publishDry(`v${version}`, extra)
  }

  it('publishes a stable version under latest when the published latest is older', async () => {
    distTags.set('@example/layer', { latest: '2.0.9' })
    const result = await publishDryAt('2.1.0')
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(
      'publish @example/layer@2.1.0 (dist-tag latest)\npublish @example/renderer@2.1.0 (dist-tag latest)\npublish create-kestrel@5.1.0 (dist-tag latest)\n',
    )
  }, 60000)

  it('publishes every package, create-kestrel included, under next for a version with a prerelease part', async () => {
    distTags.set('@example/layer', { latest: '9.0.0' })
    const result = await publishDryAt('2.1.1-rc.1')
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(
      'publish @example/layer@2.1.1-rc.1 (dist-tag next)\npublish @example/renderer@2.1.1-rc.1 (dist-tag next)\npublish create-kestrel@5.1.0 (dist-tag next)\n',
    )
  }, 60000)

  it('publishes a version of an older major under release-<major>.x', async () => {
    distTags.set('@example/renderer', { latest: '3.0.1' })
    const result = await publishDryAt('2.1.0')
    expect(result.code).toBe(0)
    expect(result.stdout).toBe(
      'publish @example/layer@2.1.0 (dist-tag release-2.x)\npublish @example/renderer@2.1.0 (dist-tag release-2.x)\npublish create-kestrel@5.1.0 (dist-tag release-2.x)\n',
    )
  }, 60000)

  it('refuses a version below the published latest of the same major before anything is published', async () => {
    distTags.set('@example/layer', { latest: '2.2.0' })
    const result = await publishDryAt('2.1.0')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('2.1.0 is below 2.2.0, the published latest of @example/layer, in the same major')
    expect(result.stdout).toBe('')
  }, 60000)

  it('compares the numbers, not the strings', async () => {
    distTags.set('@example/layer', { latest: '2.10.0' })
    const result = await publishDryAt('2.9.0')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('2.9.0 is below 2.10.0')
  }, 60000)

  it('fails on a registry answer that is neither a package nor a 404', async () => {
    failing.add('@example/renderer')
    const result = await publishDryAt('2.1.0')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('the registry answered 500 for @example/renderer')
    expect(result.stdout).toBe('')
  }, 60000)

  it('lets --dist-tag override the decision, also below the published latest', async () => {
    distTags.set('@example/layer', { latest: '2.2.0' })
    const result = await publishDryAt('2.1.0', ['--dist-tag', 'release-2.x'])
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('publish create-kestrel@5.1.0 (dist-tag release-2.x)\n')
  }, 60000)

  it('does not ask for the dist-tag of a release that is already published', async () => {
    await plan()
    for (const entry of planned().packages)
      published.set(`${entry.name}/${entry.version}`, { integrity: entry.integrity })
    distTags.set('@example/layer', { latest: '2.2.0' })
    const result = await publishDry()
    expect(result.code).toBe(0)
    expect(result.stdout).not.toContain('publish ')
  }, 60000)

  it('still chooses latest when a rerun finds part of this release published and latest already moved to it', async () => {
    await plan()
    const layer = planned().packages.find((entry) => entry.name === '@example/layer')
    published.set('@example/layer/2.1.0', { integrity: layer?.integrity ?? '' })
    distTags.set('@example/layer', { latest: '2.1.0' })
    const result = await publishDry()
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('publish @example/renderer@2.1.0 (dist-tag latest)')
  }, 60000)

  it('ranks a stable version above a prerelease of the same number when comparing with the published latest', async () => {
    distTags.set('@example/layer', { latest: '2.1.0-rc.1' })
    const result = await publishDryAt('2.1.0')
    expect(result.code).toBe(0)
    expect(result.stdout).toContain('publish @example/layer@2.1.0 (dist-tag latest)')
  }, 60000)

  it('refuses a version below a published latest that is a prerelease of a higher number', async () => {
    distTags.set('@example/layer', { latest: '2.2.0-rc.1' })
    const result = await publishDryAt('2.1.0')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('2.1.0 is below 2.2.0-rc.1, the published latest of @example/layer')
  }, 60000)

  it.each([
    ['2.1.1-rc.1', 'next', '2.1.1-rc.2', '@example/renderer'],
    ['2.1.1-rc.9', 'next', '2.1.1-rc.10', '@example/layer'],
    ['2.1.0', 'release-2.x', '2.4.0', '@example/layer'],
  ])(
    'refuses %s under %s while that dist-tag points to the higher %s',
    async (version, tag, current, name) => {
      distTags.set(name, tag === 'next' ? { next: current } : { latest: '3.0.0', [tag]: current })
      const result = await publishDryAt(version)
      expect(result.code).toBe(1)
      expect(result.stderr).toContain(`${name}@${version} is below ${current}, which the dist-tag ${tag} points to`)
      expect(result.stdout).toBe('')
    },
    60000,
  )

  it('checks create-kestrel against its own version on the dist-tag', async () => {
    distTags.set('create-kestrel', { next: '5.2.0' })
    const result = await publishDryAt('2.1.1-rc.1')
    expect(result.code).toBe(1)
    expect(result.stderr).toContain('create-kestrel@5.1.0 is below 5.2.0, which the dist-tag next points to')
  }, 60000)

  it('applies the same refusal to an overriding --dist-tag and accepts a dist-tag that points lower', async () => {
    distTags.set('@example/layer', { 'release-2.x': '2.5.0' })
    const refused = await publishDryAt('2.1.0', ['--dist-tag', 'release-2.x'])
    expect(refused.code).toBe(1)
    expect(refused.stderr).toContain('@example/layer@2.1.0 is below 2.5.0, which the dist-tag release-2.x points to')
    distTags.set('@example/layer', { next: '2.1.1-rc.1' })
    const accepted = await publishDryAt('2.1.1-rc.2')
    expect(accepted.code).toBe(0)
    expect(accepted.stdout).toContain('publish @example/layer@2.1.1-rc.2 (dist-tag next)')
  }, 60000)

  it.each(['', '6.0.2', '6.x', '6', 'v6.1', '^6', 'x', 'X', 'Release-6', 'release 6'])(
    'rejects %j as a dist-tag',
    async (name) => {
      const result = await run(['publish', '--tag', 'v2.1.0', '--dist-tag', name])
      expect(result.code).toBe(1)
      expect(result.stderr).toContain('is not usable as a dist-tag')
    },
  )

  it.each(['release-6.x', 'next', 'latest'])(
    'accepts %j as a dist-tag',
    async (name) => {
      const result = await publishDryAt('2.1.0', ['--dist-tag', name])
      expect(result.code).toBe(0)
      expect(result.stdout).toContain(`(dist-tag ${name})`)
    },
    60000,
  )
})
