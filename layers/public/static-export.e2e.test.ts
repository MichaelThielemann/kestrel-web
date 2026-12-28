import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { deflateSync } from 'node:zlib'
import { unflatten } from 'devalue'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { renderFailureOf } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { Api } from '../../e2e/support/api'
import { tempDir } from '../../test-setup/temp-dir.ts'

const ENABLED = process.env.KESTREL_STATIC_E2E === '1'
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const FAULTY_LAYER = join(REPO_ROOT, 'e2e', 'fixtures', 'faulty-layer')
const OUTPUT = join(REPO_ROOT, 'playground', '.output')
const BOOT_TIMEOUT_MS = 120_000
const SUITE_TIMEOUT_MS = 1_200_000

const SENTINELS = [
  'SENTINEL-EN-DRAFT',
  'SENTINEL-DRAFT-PAGE',
  'sentinel-folder',
  'sentinel-user',
  'SENTINEL-DE-DRAFT',
  'sentinel-tool',
  'sentinel-model',
  'SENTINEL-PHONE',
  'SENTINEL-DRAFT-PERSON',
]
const PUBLISHED_PATHS = [
  '/',
  '/en',
  '/ueber-uns',
  '/en/about',
  '/kontakt',
  '/projekte',
  '/en/press',
  '/team',
  '/leistungen',
  '/en/services',
]
const UNPUBLISHED_TRANSLATIONS: Record<string, string> = { '/projekte': 'en', '/en/press': 'de' }

const PAGE_FIELDS = new Set([
  'id',
  '_locale',
  '_links',
  '_paths',
  '_translations',
  'slug',
  'title',
  'body',
  'seo',
  'status',
  'shareImage',
  'accent',
  'layout',
])
const LOCALE_LINK_FIELDS = ['current', 'locale', 'path']
const SETTINGS_FIELDS = ['description', 'navigation', 'title', 'titlePosition', 'titleSeparator']
const MEDIA_FIELDS = [
  'alt',
  'contentType',
  'description',
  'filename',
  'focus',
  'framing',
  'height',
  'id',
  'path',
  'provenance',
  'size',
  'textOrigin',
  'title',
  'variants',
  'width',
]
const PERSON_FIELDS = ['bio', 'department', 'id', 'name', 'photo', 'profile', 'role']
const VARIANT_FIELDS = ['crop', 'format', 'height', 'path', 'size', 'width']

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown, what: string): Json {
  if (!isRecord(value)) throw new Error(`expected ${what} to be an object`)
  return value
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function gradientPng(width: number, height: number): Buffer {
  const rows: Buffer[] = []
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3)
    for (let x = 0; x < width; x += 1) {
      const t = (x + y) / (width + height)
      row[1 + x * 3] = Math.round(40 + 190 * t)
      row[2 + x * 3] = Math.round(90 + 80 * t)
      row[3 + x * 3] = Math.round(160 - 100 * t)
    }
    rows.push(row)
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

async function freePort(from: number): Promise<number> {
  for (let port = from; port < from + 100; port += 1) {
    if (port === 3000 || port === 3005) continue
    const free = await new Promise<boolean>((resolve) => {
      const server = createServer()
      server.once('error', () => resolve(false))
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
    })
    if (free) return port
  }
  throw new Error(`no free port from ${from}`)
}

async function waitForVariants(api: Api, id: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const item = await api.call('GET', `/media/${id}`)
    if (item.available !== false && Array.isArray(item.variants) && item.variants.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`media ${id} never became available`)
}

type Mode = 'direct' | 'queue'

async function idle(api: Api, mode: Mode): Promise<boolean> {
  const status = await api.call('GET', '/admin/publish-status/pages')
  if (status.stale !== 0 || status.rendering !== 0) return false
  if (mode === 'direct') return true
  const queue = await api.call('GET', '/admin/events/status')
  return queue.pending === 0 && queue.running === 0
}

async function settled(api: Api, mode: Mode): Promise<void> {
  let quiet = 0
  for (let attempt = 0; attempt < 480; attempt += 1) {
    quiet = (await idle(api, mode)) ? quiet + 1 : 0
    if (quiet >= 3) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('the pages marked for a re-render were not rendered within two minutes')
}

async function until(what: string, check: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`${what} did not happen within a minute`)
}

const prose = (id: string, html: string) => ({ id, type: 'prose', props: { body: html } })
const faulty = (id: string, fault: string, slots?: Record<string, Json[]>): Json => ({
  id,
  type: 'faulty',
  props: { fault, text: `BLOCK-${fault}` },
  ...(slots === undefined ? {} : { slots }),
})
const image = (id: string, media: unknown, alt: string) => ({ id, type: 'image', props: { image: String(media), alt } })
const internal = (label: string, id: unknown) => ({
  label,
  link: { type: 'internal', collection: 'pages', id: String(id) },
})

interface Seeded {
  admin: Api
  photo: string
  contact: string
  person: string
  services: string
  navigation: Json[]
}

async function seed(base: string, mode: Mode): Promise<Seeded> {
  const api = await new Api(base).login('admin', 'change-me')
  const photo = await api.upload('landscape.png', gradientPng(1200, 700))
  const archive = await api.upload('archive.png', gradientPng(600, 400), 'sentinel-folder')
  await waitForVariants(api, String(photo.id))
  await api.write('PATCH', `/media/${String(photo.id)}`, {
    locale: 'de',
    alt: 'Ein Farbverlauf',
    provenance: { origin: 'mixed', tool: 'sentinel-tool', model: 'sentinel-model' },
    textOrigin: { alt: { kind: 'ai', tool: 'sentinel-tool', model: 'sentinel-model' } },
  })
  await waitForVariants(api, String(archive.id))

  const create = (body: Json) => api.call('POST', '/pages', body)
  const translate = (id: unknown, body: Json) => api.write('PATCH', `/pages/${String(id)}`, body)

  const home = await create({
    locale: 'de',
    slug: 'home',
    title: 'Startseite',
    status: 'published',
    body: [prose('h1', '<p>Willkommen</p>')],
  })
  await translate(home.id, {
    locale: 'en',
    slug: 'home',
    title: 'Home',
    status: 'published',
    body: [prose('h1', '<p>Welcome</p>')],
  })
  const about = await create({
    locale: 'de',
    slug: 'ueber-uns',
    title: 'Über uns',
    status: 'published',
    shareImage: String(photo.id),
    body: [image('a1', photo.id, 'Ein Farbverlauf'), prose('a2', '<p>Wir bauen Seiten.</p>')],
  })
  await translate(about.id, {
    locale: 'en',
    slug: 'about',
    title: 'About us',
    status: 'published',
    body: [image('a1', photo.id, 'A gradient'), prose('a2', '<p>We build sites.</p>')],
  })
  const contact = await create({
    locale: 'de',
    slug: 'kontakt',
    title: 'Kontakt',
    status: 'published',
    body: [prose('c1', '<p>Schreiben Sie uns.</p>')],
  })
  const projects = await create({
    locale: 'de',
    slug: 'projekte',
    title: 'Projekte',
    status: 'published',
    body: [image('p1', archive.id, 'Archivbild')],
  })
  await translate(projects.id, {
    locale: 'en',
    slug: 'projects',
    title: 'SENTINEL-EN-DRAFT',
    status: 'draft',
    body: [prose('p2', '<p>SENTINEL-EN-DRAFT</p>')],
  })
  await create({
    locale: 'de',
    slug: 'entwurf',
    title: 'SENTINEL-DRAFT-PAGE',
    status: 'draft',
    body: [prose('d1', '<p>SENTINEL-DRAFT-PAGE</p>')],
  })
  const press = await create({
    locale: 'de',
    slug: 'presse',
    title: 'Presse',
    status: 'draft',
    seo: { title: 'SENTINEL-DE-DRAFT', description: 'SENTINEL-DE-DRAFT' },
    body: [prose('r1', '<p>Pressetext</p>')],
  })
  await translate(press.id, {
    locale: 'en',
    slug: 'press',
    title: 'Press',
    status: 'published',
    seo: {},
    body: [prose('r1', '<p>Press kit</p>')],
  })

  const services = await create({
    locale: 'de',
    slug: 'leistungen',
    title: 'Leistungen',
    status: 'published',
    seo: { title: 'Unsere Leistungen', description: 'Was wir anbieten', noindex: true },
    body: [prose('s1', '<p>Wir planen Brücken.</p>')],
  })
  await translate(services.id, { locale: 'en', slug: 'services', title: 'Services', status: 'published' })

  const department = await api.call('POST', '/departments', { locale: 'de', name: 'Planung', floor: 2 })
  const person = await api.call('POST', '/team', {
    locale: 'de',
    name: 'Ada Beispiel',
    role: 'Leitung',
    bio: '<p>Plant Brücken.</p>',
    phone: 'SENTINEL-PHONE',
    photo: String(photo.id),
    department: String(department.id),
    status: 'published',
  })
  await api.call('POST', '/team', {
    locale: 'de',
    name: 'SENTINEL-DRAFT-PERSON',
    phone: 'SENTINEL-PHONE',
    status: 'draft',
  })
  await create({
    locale: 'de',
    slug: 'team',
    title: 'Team',
    status: 'published',
    body: [{ id: 't1', type: 'team-list', props: { heading: 'Unser Team' } }],
  })

  const navigation = [
    internal('Start', home.id),
    internal('Über uns', about.id),
    internal('Kontakt', contact.id),
    { label: 'Fehlt', link: { type: 'external', url: '/fehlt' } },
  ]
  await api.write('PUT', '/settings', { locale: 'de', title: 'Kestrel Beispiel', mounts: {}, navigation })
  await api.write('PUT', '/settings', {
    locale: 'en',
    title: 'Kestrel Example',
    mounts: {},
    navigation: [internal('Home', home.id), internal('About us', about.id), internal('Press', press.id)],
  })
  await api.write('PUT', '/redirects', { rules: [{ from: '/alt', to: '/ueber-uns', status: '301' }] })

  await api.call('POST', '/users', { username: 'sentinel-user', password: 'sentinel-passphrase', roles: ['admin'] })
  const publisher = await new Api(base).login('sentinel-user', 'sentinel-passphrase')
  const queued = await publisher.call('POST', '/admin/publish-all/pages')
  expect(queued.marked).toBeGreaterThanOrEqual(PUBLISHED_PATHS.length)
  await settled(api, mode)
  return {
    admin: api,
    photo: String(photo.id),
    contact: String(contact.id),
    person: String(person.id),
    services: String(services.id),
    navigation,
  }
}

const REVIVERS: Record<string, (value: unknown) => unknown> = Object.fromEntries(
  ['NuxtError', 'EmptyShallowRef', 'EmptyRef', 'ShallowRef', 'ShallowReactive', 'Ref', 'Reactive'].map((name) => [
    name,
    (value: unknown) => value,
  ]),
)

function payloadOf(html: string): Json {
  const match = /<script\b[^>]*\bid="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)
  if (!match?.[1]) throw new Error('no __NUXT_DATA__ payload')
  const parsed: unknown = JSON.parse(match[1])
  if (!Array.isArray(parsed)) throw new Error('the payload is not a devalue array')
  return record(unflatten(parsed, REVIVERS), 'the payload')
}

function htmlAttribute(html: string, name: string): string | null {
  const tag = /<html\b[^>]*>/i.exec(html)?.[0] ?? ''
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null
}

function exportedFile(siteRoot: string, path: string): string {
  return join(siteRoot, path === '/' ? '' : path.slice(1), 'index.html')
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    return statSync(full).isDirectory() ? filesUnder(full) : [full]
  })
}

function shapeProblems(key: string, value: unknown, unknown: string[]): string[] {
  const sorted = (object: Json) => Object.keys(object).sort()
  if (key.startsWith('site:settings:')) {
    const keys = sorted(record(value, key))
    return JSON.stringify(keys) === JSON.stringify(SETTINGS_FIELDS) ? [] : [`${key}: ${keys.join(',')}`]
  }
  if (key.startsWith('site:locales:')) {
    if (!Array.isArray(value)) return [`${key}: not a list`]
    return value.flatMap((link) =>
      JSON.stringify(sorted(record(link, key))) === JSON.stringify(LOCALE_LINK_FIELDS)
        ? []
        : [`${key}: ${sorted(record(link, key)).join(',')}`],
    )
  }
  if (key.startsWith('media:')) {
    if (value === null) return []
    const item = record(value, key)
    const problems =
      JSON.stringify(sorted(item)) === JSON.stringify(MEDIA_FIELDS) ? [] : [`${key}: ${sorted(item).join(',')}`]
    const { origin: _origin, ...maker } = record(item.provenance, key)
    const origins = Object.values(record(item.textOrigin, key))
      .filter(isRecord)
      .flatMap(({ kind: _kind, ...rest }) => Object.keys(rest))
    if (Object.keys(maker).length + origins.length > 0)
      problems.push(`${key} origin: ${[...Object.keys(maker), ...origins].join(',')}`)
    const variants = Array.isArray(item.variants) ? item.variants : []
    for (const variant of variants)
      if (JSON.stringify(sorted(record(variant, key))) !== JSON.stringify(VARIANT_FIELDS))
        problems.push(`${key} variant: ${sorted(record(variant, key)).join(',')}`)
    return problems
  }
  if (key.startsWith('site:')) {
    return Object.keys(record(value, key))
      .filter((field) => !PAGE_FIELDS.has(field))
      .map((field) => `${key}: unexpected field ${field}`)
  }
  if (key.startsWith('data:team:')) {
    const { items } = record(value, key)
    return (Array.isArray(items) ? items : [null]).flatMap((item) =>
      JSON.stringify(sorted(record(item, key))) === JSON.stringify(PERSON_FIELDS)
        ? []
        : [`${key}: ${sorted(record(item, key)).join(',')}`],
    )
  }
  unknown.push(key)
  return []
}

const ADMIN_ROOT = /^\.\.\/\.\.\/layers\/admin\/app\/(pages|layouts|middleware)\//
const PUBLIC_ROOT = /^\.\.\/\.\.\/layers\/public\/app\/(pages|layouts)\//

function filesOf(dependencies: unknown): string[] {
  if (!isRecord(dependencies)) return []
  return ['preload', 'styles'].flatMap((kind) =>
    Object.values(isRecord(dependencies[kind]) ? dependencies[kind] : {}).map((meta) =>
      isRecord(meta) ? String(meta.file) : '',
    ),
  )
}

async function adminOnlyFiles(): Promise<Set<string>> {
  const loaded: unknown = await import(
    pathToFileURL(join(OUTPUT, 'server', 'chunks', 'virtual', 'precomputed.mjs')).href
  )
  const precomputed = record(record(loaded, 'precomputed module').default, 'precomputed manifest')
  const dependencies = record(precomputed.dependencies, 'dependencies')
  const entries = Array.isArray(precomputed.entrypoints) ? precomputed.entrypoints.map(String) : []
  const publicFiles = new Set(
    [...entries, ...Object.keys(dependencies).filter((id) => PUBLIC_ROOT.test(id))].flatMap((id) =>
      filesOf(dependencies[id]),
    ),
  )
  return new Set(
    Object.keys(dependencies)
      .filter((id) => ADMIN_ROOT.test(id))
      .flatMap((id) => filesOf(dependencies[id]))
      .filter((file) => !publicFiles.has(file)),
  )
}

function prefetchHrefs(html: string): string[] {
  return [...html.matchAll(/<link\b[^>]*\brel="prefetch"[^>]*>/g)].map(
    (tag) => /\bhref="([^"]*)"/.exec(tag[0])?.[1] ?? '',
  )
}

let buildId = ''

function productionEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith('VITEST') && name !== 'TEST' && name !== 'NODE_ENV',
    ),
  )
  return { ...env, NODE_ENV: 'production', ...extra }
}

function stopServer(child: ChildProcess | null): void {
  if (child?.pid === undefined) return
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch {
    child.kill('SIGKILL')
  }
}

const mtime = (file: string): number | null => (existsSync(file) ? statSync(file).mtimeMs : null)

describe.skipIf(!ENABLED)('a static export of the playground', () => {
  beforeAll(() => {
    const built = spawnSync('pnpm', ['build'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: productionEnv({ KESTREL_E2E_LAYER_DIR: FAULTY_LAYER }),
    })
    if (built.status !== 0) throw new Error(`nuxt build failed\n${built.stdout}\n${built.stderr}`)
    buildId = String(
      record(JSON.parse(readFileSync(join(OUTPUT, 'public', '_nuxt', 'builds', 'latest.json'), 'utf8')), 'latest.json')
        .id,
    )
    expect(buildId).toMatch(/^[0-9a-f-]{36}$/)
  }, SUITE_TIMEOUT_MS)

  describe.each<Mode>(['direct', 'queue'])('with %s event delivery', (mode) => {
    let workDir: string | null = null
    let server: ChildProcess | null = null
    let base = ''
    let seeded: Seeded | null = null

    beforeAll(async () => {
      workDir = tempDir(`kestrel-static-export-${mode}-`)
      const port = await freePort(Number(process.env.KESTREL_STATIC_E2E_PORT ?? 3010))
      base = `http://127.0.0.1:${port}`
      const log = openSync(join(workDir, 'server.log'), 'w')
      server = spawn(process.execPath, [join(OUTPUT, 'server', 'index.mjs')], {
        detached: true,
        stdio: ['ignore', log, log],
        env: productionEnv({
          PORT: String(port),
          NITRO_PORT: String(port),
          NITRO_HOST: '127.0.0.1',
          KESTREL_DATA_DIR: join(workDir, 'data'),
          KESTREL_MIGRATIONS: 'apply',
          KESTREL_E2E_FAULT_FILE: join(workDir, 'source-down'),
          KESTREL_E2E_DATA_FAULT_FILE: join(workDir, 'data-down'),
          KESTREL_PLAYGROUND_EVENTS_QUEUE: mode === 'queue' ? '1' : '0',
        }),
      })
      closeSync(log)
      const deadline = Date.now() + BOOT_TIMEOUT_MS
      for (;;) {
        const ready = await fetch(`${base}/api/ready`).then(
          (response) => response.ok,
          () => false,
        )
        if (ready) break
        if (Date.now() > deadline)
          throw new Error(
            `the server did not become ready\n${readFileSync(join(workDir, 'server.log'), 'utf8').slice(-4000)}`,
          )
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
      seeded = await seed(base, mode)
    }, SUITE_TIMEOUT_MS)

    afterAll(() => {
      stopServer(server)
      server = null
      if (workDir !== null) rmSync(workDir, { recursive: true, force: true })
    })

    const siteRoot = () => join(workDir ?? '', 'data', 'blobs', 'site')
    const page = (path: string) => exportedFile(siteRoot(), path)
    const admin = (): Api => {
      if (seeded === null) throw new Error('expected the seed to have run')
      return seeded.admin
    }

    it('delivers events through the configured module', async () => {
      const queue = await fetch(`${base}/api/admin/events/status`, {
        headers: { authorization: `Bearer ${admin().token ?? ''}` },
      })
      expect(queue.status).toBe(mode === 'queue' ? 200 : 404)
    })

    it('marks every published page as static, names the running build and embeds its own page data', () => {
      for (const path of PUBLISHED_PATHS) {
        const html = readFileSync(page(path), 'utf8')
        expect(htmlAttribute(html, 'data-kestrel-delivery'), path).toBe('static')
        expect(htmlAttribute(html, 'data-kestrel-build'), path).toBe(buildId)
        const payload = payloadOf(html)
        expect(payload.path, path).toBe(path)
        expect(record(payload.data, 'data')[`site:${path}`], path).toBeDefined()
      }
    })

    it('answers an address without a page with 404, not with the 500 of a failed read', async () => {
      const answer = await fetch(`${base}/no-such-page`, { headers: { accept: 'text/html' } })
      expect(answer.status).toBe(404)
    })

    it('serves no page from the Node origin with the marker, and every one with the build id', async () => {
      for (const path of PUBLISHED_PATHS) {
        const html = await (await fetch(`${base}${path}`)).text()
        expect(htmlAttribute(html, 'data-kestrel-delivery'), path).toBeNull()
        expect(htmlAttribute(html, 'data-kestrel-build'), path).toBe(buildId)
      }
    })

    it('prefetches no admin chunk from a published page, exported or rendered on the Node origin', async () => {
      const admin = await adminOnlyFiles()
      expect(admin.size).toBeGreaterThan(0)
      for (const path of PUBLISHED_PATHS) {
        for (const html of [readFileSync(page(path), 'utf8'), await (await fetch(`${base}${path}`)).text()]) {
          expect(
            prefetchHrefs(html).filter((href) => admin.has(href.split('/').pop() ?? '')),
            path,
          ).toEqual([])
        }
      }
    })

    it('exports no draft, no unpublished translation, no internal media field and no user data', async () => {
      const hits = filesUnder(siteRoot()).flatMap((file) => {
        const text = readFileSync(file, 'latin1')
        return SENTINELS.filter((sentinel) => text.includes(sentinel)).map(
          (sentinel) => `${relative(siteRoot(), file)}: ${sentinel}`,
        )
      })
      expect(hits).toEqual([])

      const unknown: string[] = []
      for (const path of PUBLISHED_PATHS) {
        const html = readFileSync(page(path), 'utf8')
        const payload = payloadOf(html)
        const data = record(payload.data, 'data')
        const problems = Object.entries(data).flatMap(([key, value]) => shapeProblems(key, value, unknown))
        expect(problems, path).toEqual([])

        const translations = record(record(data[`site:${path}`], 'page')._translations ?? {}, '_translations')
        const unpublished = UNPUBLISHED_TRANSLATIONS[path]
        if (unpublished !== undefined) expect(translations[unpublished], path).not.toBe(true)

        const anonymous = await (await fetch(`${base}${path}`)).text()
        expect(payloadOf(anonymous), path).toEqual(payload)
      }
      if (unknown.length > 0)
        console.info(`payload keys outside the layer's public shapes: ${[...new Set(unknown)].join(', ')}`)
      expect(existsSync(page('/entwurf'))).toBe(false)
    })

    it('exports a translation with the values of its own language only', async () => {
      expect(await admin().call('GET', `/admin/pages/${seeded?.services ?? ''}?locale=en`)).toMatchObject({
        body: null,
        seo: null,
      })
      const german = readFileSync(page('/leistungen'), 'utf8')
      expect(german).toContain('Wir planen Brücken.')
      expect(german).toContain('<meta name="robots" content="noindex, nofollow">')

      const english = readFileSync(page('/en/services'), 'utf8')
      expect(english).toContain('<title>Services')
      expect(english).not.toMatch(/Leistungen|Brücken|anbieten|<meta name="robots"/)
      expect(record(record(payloadOf(english).data, 'data')['site:/en/services'], 'page')).toMatchObject({
        title: 'Services',
        body: null,
        seo: null,
      })
      expect(english).toMatch(/<a\b[^>]*href="\/leistungen"/)
    })

    it('renders every published page on the Node origin the same for a visitor, a signed-in editor and an editor who logged out', async () => {
      if (seeded === null) throw new Error('expected the seed to have run')
      const editorName = `parity-editor-${mode}`
      await admin().call('POST', '/users', { username: editorName, password: 'parity-passphrase', roles: ['editor'] })
      const editor = await new Api(base).login(editorName, 'parity-passphrase')
      const loggedOut = await new Api(base).login(editorName, 'parity-passphrase')
      await loggedOut.call('POST', '/logout')
      const render = async (path: string, token: string | null): Promise<{ body: string; payload: Json }> => {
        const html = await (
          await fetch(`${base}${path}`, { headers: token === null ? {} : { cookie: `__Host-kestrel_token=${token}` } })
        ).text()
        return { body: /<body[\s\S]*<\/body>/.exec(html)?.[0] ?? '', payload: payloadOf(html) }
      }
      for (const path of PUBLISHED_PATHS) {
        const visitor = await render(path, null)
        expect(visitor.body, path).not.toBe('')
        expect(await render(path, editor.token), `${path} signed in`).toEqual(visitor)
        expect(await render(path, loggedOut.token), `${path} after logging out`).toEqual(visitor)
        const page = record(record(visitor.payload.data, 'data')[`site:${path}`], 'page')
        expect(page, path).not.toHaveProperty('createdAt')
        expect(page, path).not.toHaveProperty('updatedAt')
      }
      const about = await render('/ueber-uns', null)
      expect(about.body).toContain(`/media/${seeded.photo}/variants/`)
      expect(about.body).toContain('href="/en/about"')
    }, 180_000)

    it('re-renders every published page after a settings change, without any page being saved', async () => {
      if (seeded === null) throw new Error('expected the seed to have run')
      const before = new Map(PUBLISHED_PATHS.map((path) => [path, mtime(page(path))]))
      await admin().write('PUT', '/settings', {
        locale: 'de',
        title: 'Kestrel Beispiel Zwei',
        mounts: {},
        navigation: seeded.navigation,
      })
      await until('the settings re-render', () =>
        PUBLISHED_PATHS.every((path) => mtime(page(path)) !== before.get(path)),
      )
      await settled(admin(), mode)
      for (const path of PUBLISHED_PATHS) {
        if (!path.startsWith('/en')) expect(readFileSync(page(path), 'utf8'), path).toContain('Kestrel Beispiel Zwei')
      }
    }, 180_000)

    it('re-renders only the pages that show a media item after its alt text changes', async () => {
      if (seeded === null) throw new Error('expected the seed to have run')
      const untouchedBefore = mtime(page('/kontakt'))
      await admin().write('PATCH', `/media/${seeded.photo}`, { locale: 'de', alt: 'Ein neuer Alternativtext' })
      await until('the media re-render', () =>
        readFileSync(page('/ueber-uns'), 'utf8').includes('Ein neuer Alternativtext'),
      )
      await settled(admin(), mode)
      expect(mtime(page('/kontakt'))).toBe(untouchedBefore)
    }, 180_000)

    it('re-renders the pages that link to a page whose path changed, and keeps the old file for now', async () => {
      if (seeded === null) throw new Error('expected the seed to have run')
      await admin().write('PATCH', `/pages/${seeded.contact}`, { locale: 'de', slug: 'kontakt-neu' })
      await until(
        'the link re-render',
        () => existsSync(page('/kontakt-neu')) && readFileSync(page('/'), 'utf8').includes('href="/kontakt-neu"'),
      )
      await settled(admin(), mode)
      expect(existsSync(page('/kontakt'))).toBe(true)
      for (const path of ['/', '/ueber-uns', '/kontakt-neu']) {
        const html = readFileSync(page(path), 'utf8')
        expect(html, path).toContain('href="/kontakt-neu"')
        expect(html, path).not.toContain('href="/kontakt"')
      }
    }, 180_000)

    const searchText = (path: string): string | null => {
      const index = join(siteRoot(), '_search', 'de.json')
      if (!existsSync(index)) return null
      const { entries } = record(JSON.parse(readFileSync(index, 'utf8')), 'the search index')
      const list: unknown[] = Array.isArray(entries) ? entries : []
      const entry = list.find((candidate) => isRecord(candidate) && candidate.url === path)
      return isRecord(entry) ? String(entry.text) : null
    }

    it('writes the file and the search entry of a page when it is published, follows a change and removes both when it is withdrawn', async () => {
      const file = page('/aktuelles')
      const text = () => (existsSync(file) ? readFileSync(file, 'utf8') : '')
      const created = await admin().call('POST', '/pages', {
        locale: 'de',
        slug: 'aktuelles',
        title: 'Aktuelles',
        status: 'draft',
        body: [prose('n1', '<p>Erste Fassung</p>')],
      })
      const save = (body: Json) => admin().write('PATCH', `/pages/${String(created.id)}`, { locale: 'de', ...body })
      await settled(admin(), mode)
      expect(existsSync(file)).toBe(false)
      expect(searchText('/aktuelles')).toBeNull()

      await save({ status: 'published' })
      await until('the export of the published page', () => text().includes('Erste Fassung'))
      await until(
        'the search entry of the published page',
        () => searchText('/aktuelles')?.includes('Erste Fassung') === true,
      )
      await settled(admin(), mode)
      expect(htmlAttribute(text(), 'data-kestrel-delivery')).toBe('static')

      await save({ body: [prose('n1', '<p>Zweite Fassung</p>')] })
      await until('the export of the changed page', () => text().includes('Zweite Fassung'))
      await until(
        'the search entry of the changed page',
        () => searchText('/aktuelles')?.includes('Zweite Fassung') === true,
      )
      await settled(admin(), mode)
      expect(text()).not.toContain('Erste Fassung')
      expect(searchText('/aktuelles')).not.toContain('Erste Fassung')

      await save({ status: 'draft' })
      await until('the removal of the withdrawn page', () => !existsSync(file))
      await until('the removal of its search entry', () => searchText('/aktuelles') === null)
      expect(searchText('/ueber-uns')).not.toBeNull()
      await settled(admin(), mode)
      expect(existsSync(file)).toBe(false)
    }, 180_000)

    describe('a page whose render leaves a part out', () => {
      const NULL_READ = "Cannot read properties of undefined (reading 'text')"
      const exported = (file: string) =>
        existsSync(join(siteRoot(), file)) ? readFileSync(join(siteRoot(), file), 'utf8') : ''
      const html = (path: string) => (existsSync(page(path)) ? readFileSync(page(path), 'utf8') : '')
      const create = async (slug: string, body: Json[], extra: Json = {}): Promise<string> =>
        String(
          (
            await admin().call('POST', '/pages', {
              locale: 'de',
              slug,
              title: slug,
              status: 'published',
              body,
              ...extra,
            })
          ).id,
        )
      const change = (id: string, body: Json) => admin().write('PATCH', `/pages/${id}`, { locale: 'de', ...body })
      const deliveryOf = async (id: string): Promise<Json> => {
        const answer = await admin().call('GET', `/admin/publish-status/pages/${id}`)
        return record(Array.isArray(answer.items) ? answer.items[0] : undefined, `the delivery of ${id}`)
      }
      const inState = async (id: string, state: string): Promise<Json> => {
        for (let attempt = 0; attempt < 480; attempt += 1) {
          const answer = await admin().call('GET', `/admin/publish-status/pages/${id}`)
          if (Array.isArray(answer.items) && isRecord(answer.items[0]) && answer.items[0].state === state)
            return answer.items[0]
          await new Promise((resolve) => setTimeout(resolve, 250))
        }
        throw new Error(`${id} did not reach the state ${state}: ${JSON.stringify(await deliveryOf(id))}`)
      }
      const serverLog = () => readFileSync(join(workDir ?? '', 'server.log'), 'utf8')
      const nested = (left: Json[]): Json => ({
        id: 'c',
        type: 'columns',
        props: {},
        slots: { left, right: [prose('r', '<p>RIGHT</p>')] },
      })

      it.each<[string, Json[], string, string, string]>([
        ['a block whose setup throws', [faulty('f', 'setup')], '2, id f', 'Error', 'fault setup'],
        ['a block whose template throws', [faulty('f', 'template')], '2, id f', 'TypeError', NULL_READ],
        ['a block whose server prefetch rejects', [faulty('f', 'prefetch')], '2, id f', 'Error', 'fault prefetch'],
        ['an async component that does not load', [faulty('f', 'loader')], '2, id f', 'Error', 'fault loader'],
        ['a component inside a block', [faulty('f', 'child')], '2, id f', 'TypeError', NULL_READ],
        ['an async component inside a block', [faulty('f', 'asyncChild')], '2, id f', 'Error', 'fault async setup'],
        [
          'a block in a slot',
          [nested([prose('l', '<p>LEFT</p>'), faulty('f', 'template')])],
          '2.left.2, id f',
          'TypeError',
          NULL_READ,
        ],
      ])(
        'keeps the file, the search entry and names the block for %s, while a visitor gets the page without it',
        async (name, blocks, place, code, message) => {
          const slug = `fault-${name.replaceAll(' ', '-')}`
          const path = `/${slug}`
          const id = await create(slug, [prose('a', '<p>BEFORE</p>')])
          await until(
            'the first export',
            () => html(path).includes('BEFORE') && searchText(path)?.includes('BEFORE') === true,
          )
          await settled(admin(), mode)
          const kept = html(path)

          await change(id, { body: [prose('a', '<p>AFTER</p>'), ...blocks, prose('z', '<p>LAST</p>')] })
          const status = await inState(id, 'error')
          expect(status.error).toContain(
            `${path}: Block "faulty" (position ${place}) failed to render: ${code}; the server log has the message`,
          )
          expect(status.error).not.toContain(message)
          expect(serverLog()).toContain(
            `kestrel: block "faulty" (position ${place}) on ${path} failed to render, the page leaves the block out: ${message}`,
          )
          expect(html(path)).toBe(kept)
          expect(searchText(path)).toContain('BEFORE')

          const visitor = await fetch(`${base}${path}`)
          const shown = await visitor.text()
          expect(visitor.status).toBe(200)
          expect(visitor.headers.get('x-kestrel-render-problems')).toBe('1')
          const main = /<main[\s\S]*<\/main>/.exec(shown)?.[0] ?? ''
          expect(main).toContain('AFTER')
          expect(main).toContain('LAST')
          expect(main).not.toContain('block-faulty')
          expect(shown).not.toContain(message)
          for (const [header, value] of visitor.headers) expect(`${header}: ${value}`).not.toContain('fault')

          await change(id, { body: [prose('a', '<p>AFTER</p>')] })
          await until('the export of the corrected page', () => html(path).includes('AFTER'))
          expect(await inState(id, 'live')).toMatchObject({ error: null })
        },
        180_000,
      )

      it('leaves a text over the limits of the server out for a visitor, keeps the file and names its block and field', async () => {
        const path = '/fault-richtext'
        const text = (html: string) => ({ ...faulty('f', 'richtext'), props: { fault: 'richtext', text: html } })
        const id = await create(path.slice(1), [prose('a', '<p>BEFORE</p>'), text('<b>SHORT</b>')])
        await until('the first export', () => html(path).includes('<b>SHORT</b>'))
        await settled(admin(), mode)

        await change(id, {
          body: [
            prose('a', '<p>AFTER</p>'),
            text(`${'<b>'.repeat(600)}DEEP${'</b>'.repeat(600)}`),
            prose('z', '<p>LAST</p>'),
          ],
        })
        const reason = `${path}: Block "faulty" (position 2, id f) has a text at "/text" that is not read: markup-too-deep`
        const status = await inState(id, 'error')
        expect(String(status.error)).toMatch(new RegExp(`${reason.replace(/[()]/g, '\\$&')}$`))
        expect(html(path)).toContain('BEFORE')
        expect(serverLog()).toContain(
          `kestrel: the text at "/text" of block "faulty" (position 2, id f) on ${path} has more than 512 elements inside each other, so the page leaves it out (markup-too-deep; fix: `,
        )

        const visitor = await fetch(`${base}${path}`)
        const shown = await visitor.text()
        expect(visitor.status).toBe(200)
        expect(visitor.headers.get('x-kestrel-render-problems')).toBe('1')
        const main = /<main[\s\S]*<\/main>/.exec(shown)?.[0] ?? ''
        expect(main).toMatch(/AFTER[\s\S]*block-faulty[\s\S]*LAST/)
        expect(main).not.toContain('DEEP')
        expect(main).not.toMatch(/too-deep|512|error/i)

        await change(id, { status: 'draft' })
        await settled(admin(), mode)
      }, 180_000)

      it('writes no file and no search entry for a first publish that fails', async () => {
        const id = await create('fault-first', [prose('a', '<p>FIRST</p>'), faulty('f', 'setup')])
        expect(await inState(id, 'error')).toMatchObject({ path: null, publishedAt: null })
        expect(existsSync(page('/fault-first'))).toBe(false)
        expect(searchText('/fault-first')).toBeNull()
        await change(id, { status: 'draft' })
        await settled(admin(), mode)
      }, 180_000)

      it.each<[string, Json, string]>([
        [
          'a layout that throws',
          { layout: 'faulty', body: [prose('a', '<p>AFTER</p>')] },
          'Page layout failed to render: TypeError; the server log has the message',
        ],
        [
          'a layout that answers 503',
          { layout: 'closed', body: [prose('a', '<p>AFTER</p>')] },
          'Page layout could not read a data source: HTTP 503; the server log has the message',
        ],
        [
          'a head hook that throws',
          { body: [prose('a', '<p>AFTER</p>'), faulty('f', 'headHook')] },
          'Page head failed to render: TypeError; the server log has the message',
        ],
        [
          'a page title that throws',
          { body: [prose('a', '<p>AFTER</p>'), faulty('f', 'head')] },
          'Page failed to render outside its blocks: TypeError; the server log has the message',
        ],
      ])(
        'names %s as a failure outside the blocks and keeps the file',
        async (name, broken, reason) => {
          const path = `/fault-${name.replaceAll(' ', '-')}`
          const id = await create(path.slice(1), [prose('a', '<p>BEFORE</p>')])
          await until('the first export', () => html(path).includes('BEFORE'))
          await settled(admin(), mode)
          await change(id, broken)
          expect((await inState(id, 'error')).error).toContain(`${path}: ${reason}`)
          expect(html(path)).toContain('BEFORE')
          await change(id, { status: 'draft' })
          await settled(admin(), mode)
        },
        180_000,
      )

      it('keeps the error messages of failed blocks out of the HTML an editable page and the preview are served with', async () => {
        for (const path of ['/faulty-editable', '/_preview/new?embed=1']) {
          const response = await fetch(`${base}${path}`)
          expect(response.status).toBe(200)
          const shown = await response.text()
          expect(shown).not.toMatch(/fault (?:setup|prefetch|async setup)/)
          expect(shown).not.toContain('Cannot read properties')
        }
        expect((await fetch(`${base}/faulty-editable`)).headers.get('x-kestrel-render-problems')).toBe('5')
      })

      it('tells no visitor the address, the key and the message of a failed request, on an exported page and on one rendered on request', async () => {
        const INTERNAL = /internal-feed|SECRETKEY|65099|no response|fetch failed|menu service|\.mjs:\d|node:internal/
        const handled = await create('fault-feed', [faulty('f', 'feed')])
        await until('the export', () => html('/fault-feed').includes('FEED-closed'))
        expect(await inState(handled, 'live')).toMatchObject({ error: null })
        expect(html('/fault-feed')).toContain('PRINTED Internal Server Error')
        expect(html('/fault-feed')).not.toMatch(INTERNAL)
        await until(
          'the text export',
          () => exported('_search/de.json').includes('PRINTED') && exported('llms-full.txt').includes('PRINTED'),
        )
        for (const file of ['_search/de.json', 'llms-full.txt']) expect(exported(file), file).not.toMatch(INTERNAL)

        const passedOn = await create('fault-feed-passed-on', [faulty('f', 'feedPassedOn')])
        expect((await inState(passedOn, 'error')).error).toBe(
          '/fault-feed-passed-on: Block "faulty" (position 1, id f) could not read its data source: ECONNREFUSED; the server log has the message',
        )
        const layout = await create('fault-feed-layout', [prose('a', '<p>AFTER</p>')], { layout: 'feed' })
        expect((await inState(layout, 'error')).error).toBe(
          '/fault-feed-layout: Page layout could not read a data source: ECONNREFUSED; the server log has the message',
        )
        const closed = await create('fault-closed', [prose('a', '<p>AFTER</p>')], { layout: 'closed' })
        await inState(closed, 'error')

        const moments = [
          'setup',
          'template',
          'head',
          'headEntry',
          'attribute',
          'prefetch',
          'rendered',
          'early',
          'before',
          'route',
          'html',
          'response',
        ]
        const answers: [string, number][] = [
          ...moments.map((at): [string, number] => [`/faulty-moment?at=${at}`, 503]),
          ['/faulty-moment?at=headHook', 200],
          ['/fault-feed', 200],
          ['/fault-feed-passed-on', 200],
          ['/fault-feed-layout', 500],
          ['/fault-closed', 503],
          ['/faulty-feed', 200],
          ['/faulty-feed?fail=1', 500],
        ]
        for (const [path, status] of answers) {
          for (const accept of ['text/html', 'application/json', '*/*']) {
            const response = await fetch(`${base}${path}`, { headers: { accept } })
            const shown = await response.text()
            expect(response.status, path).toBe(status)
            expect(`${response.statusText} ${[...response.headers].flat().join(' ')}`, path).not.toMatch(INTERNAL)
            expect(shown, `${path} as ${accept}`).not.toMatch(INTERNAL)
          }
          expect(await (await fetch(`${base}${path.split('?', 1)[0] ?? ''}/_payload.json`)).text(), path).not.toMatch(
            INTERNAL,
          )
        }
        expect(serverLog()).toContain('SECRETKEY')
        expect((await fetch(`${base}/faulty-moment?at=api`)).status).toBe(200)
        expect(serverLog()).toMatch(/api answered .*none-such/)
        expect((await fetch(`${base}/faulty-moment?at=headHook`)).headers.get('x-kestrel-render-problems')).toBe('1')
        for (const id of [passedOn, layout, closed]) await change(id, { status: 'draft' })
        await settled(admin(), mode)
      }, 180_000)

      it('publishes a page whose block handles its own failed request', async () => {
        const id = await create('fault-handled', [faulty('f', 'handled')])
        await until('the export', () => html('/fault-handled').includes('BLOCK-handled'))
        expect(await inState(id, 'live')).toMatchObject({ error: null })
      }, 180_000)

      it.each([
        ['cannot be read', '503', 'HTTP 503'],
        ['the site does not serve', '404', 'ERR_DATA_ROUTE'],
      ])(
        'keeps a page whose collection data %s, names the data, and exports the page once it can be read',
        async (_case, status, code) => {
          const down = join(workDir ?? '', 'data-down')
          const list: Json = { id: 'l', type: 'team-list', props: { heading: 'LISTED' } }
          const id = await create(`fault-data-${status}`, [prose('a', '<p>BEFORE</p>'), list])
          const path = `/fault-data-${status}`
          await until('the first export', () => html(path).includes('BEFORE') && html(path).includes('Ada Beispiel'))
          await settled(admin(), mode)
          const kept = html(path)

          writeFileSync(down, status)
          await change(id, { body: [prose('a', '<p>AFTER</p>'), list] })
          const { error } = await inState(id, 'error')
          const failure = renderFailureOf(String(error))
          expect(failure).toMatchObject({ blocks: [], others: 0 })
          expect(
            failure?.requests.map((request) => `${request.subject} ${request.name}: ${request.code}`).sort(),
          ).toEqual([`data departments: ${code}`, `data team: ${code}`])
          expect(error).not.toContain('SECRETKEY')
          expect(html(path)).toBe(kept)
          const shown = await (await fetch(`${base}${path}`)).text()
          expect(shown).toContain('AFTER')
          expect(shown).not.toContain('SECRETKEY')

          rmSync(down)
          await change(id, { body: [prose('a', '<p>AGAIN</p>'), list] })
          await until(
            'the export with the entries',
            () => html(path).includes('AGAIN') && html(path).includes('Ada Beispiel'),
          )
          expect(await inState(id, 'live')).toMatchObject({ error: null })
        },
        180_000,
      )

      it('keeps every page when a shared block breaks in a full re-render, names it on each, and recovers without a change once its source answers', async () => {
        const slugs = ['fault-shared-1', 'fault-shared-2', 'fault-shared-3']
        const ids: string[] = []
        for (const slug of slugs) ids.push(await create(slug, [prose('a', `<p>${slug}</p>`), faulty('f', 'source')]))
        await until('the exports', () => slugs.every((slug) => html(`/${slug}`).includes('BLOCK-source')))
        await settled(admin(), mode)
        const kept = slugs.map((slug) => html(`/${slug}`))

        const down = join(workDir ?? '', 'source-down')
        writeFileSync(down, '')
        await admin().call('POST', '/admin/publish-all/pages')
        for (const id of ids) {
          const { error } = await inState(id, 'error')
          expect(renderFailureOf(String(error))?.blocks).toEqual([
            { kind: 'source', type: 'faulty', id: 'f', position: '2' },
          ])
          expect(error).toContain('could not read its data source: ECONNREFUSED')
          expect(error).not.toContain('127.0.0.1')
        }
        expect(slugs.map((slug) => html(`/${slug}`))).toEqual(kept)

        rmSync(down)
        for (const id of ids) expect(await inState(id, 'live')).toMatchObject({ error: null })
      }, 400_000)
    })

    it('writes a collection without pages as a data file with the named fields, lists it in the page that shows it, and both follow a change', async () => {
      if (seeded === null) throw new Error('expected the seed to have run')
      const { person } = seeded
      const data = (): Json =>
        record(JSON.parse(readFileSync(join(siteRoot(), '_data', 'team', 'de.json'), 'utf8')), 'the data file')
      const people = (): Json[] => {
        const { items } = data()
        return Array.isArray(items) ? items.filter(isRecord) : []
      }
      const shown = (name: string) =>
        people().some((entry) => entry.name === name) && readFileSync(page('/team'), 'utf8').includes(name)
      const untouched = mtime(page('/ueber-uns'))
      await until(
        'the data file and its page',
        () => existsSync(join(siteRoot(), '_data', 'team', 'de.json')) && shown('Ada Beispiel'),
      )
      expect(people()).toHaveLength(1)
      expect(Object.keys(people()[0] ?? {}).sort()).toEqual(PERSON_FIELDS)
      expect(people()[0]).toMatchObject({
        id: person,
        role: 'Leitung',
        department: { name: 'Planung' },
        photo: { provenance: { origin: 'mixed' } },
      })
      expect(readFileSync(page('/team'), 'utf8')).toContain(`id="team-${person}"`)
      expect(await (await fetch(`${base}/_data/team/de.json`)).json()).toMatchObject({ items: people() })

      await admin().write('PATCH', `/team/${person}`, { locale: 'de', name: 'Ada Neumann' })
      await until('the changed entry', () => shown('Ada Neumann'))
      await settled(admin(), mode)
      expect(readFileSync(page('/team'), 'utf8')).not.toContain('Ada Beispiel')
      expect(mtime(page('/ueber-uns'))).toBe(untouched)

      await admin().write('PATCH', `/team/${person}`, { locale: 'de', status: 'draft' })
      await until(
        'the withdrawn entry',
        () => people().length === 0 && !readFileSync(page('/team'), 'utf8').includes('Ada Neumann'),
      )
      await settled(admin(), mode)
    }, 180_000)

    it('removes the old file of the moved page two minutes after the move, with the queue at the next run of the recovery pass', async () => {
      const wait = mode === 'queue' ? 450_000 : 180_000
      await expect.poll(() => existsSync(page('/kontakt')), { timeout: wait, interval: 1000 }).toBe(false)
      expect(existsSync(page('/kontakt-neu'))).toBe(true)
    }, 480_000)
  })
})
