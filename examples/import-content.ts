import { crc32, deflateSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'

type Json = Record<string, unknown>
type Locale = 'de' | 'en'
type Rgb = [number, number, number]

const LOCALES: readonly Locale[] = ['de', 'en']
const DEFAULT_LOCALE: Locale = 'de'
const MEDIA_FOLDER = 'legacy-import'
const FALLBACK_SITE_TITLE: Record<Locale, string> = { de: 'Handbuch-Archiv', en: 'Manual archive' }
const PUBLISH_DEADLINE_MS = 120_000
const VARIANT_DEADLINE_MS = 60_000
const MAX_ATTEMPTS = 5

interface LegacyImage {
  legacyId: string
  filename: string
  from: Rgb
  to: Rgb
}

interface LegacyText {
  slug: string
  title: string
  html: string
  figureAlt?: string
  navigationLabel?: string
}

interface LegacyPage {
  legacyId: string
  parent: string | null
  cover: string | null
  figure: string | null
  texts: Partial<Record<Locale, LegacyText>>
}

const LEGACY_IMAGES: readonly LegacyImage[] = [
  { legacyId: 'img-1', filename: 'handbook-cover.png', from: [40, 90, 160], to: [230, 170, 60] },
  { legacyId: 'img-2', filename: 'setup-diagram.png', from: [30, 140, 90], to: [220, 200, 60] },
]

const LEGACY_PAGES: readonly LegacyPage[] = [
  {
    legacyId: 'page-100',
    parent: null,
    cover: 'img-1',
    figure: null,
    texts: {
      de: {
        slug: 'handbuch',
        title: 'Handbuch',
        html: '<h2>Handbuch</h2><p>Alles zum Einstieg steht unter den Unterseiten.</p>',
        navigationLabel: 'Handbuch',
      },
      en: {
        slug: 'handbook',
        title: 'Handbook',
        html: '<h2>Handbook</h2><p>Everything about getting started is on the subpages.</p>',
        navigationLabel: 'Handbook',
      },
    },
  },
  {
    legacyId: 'page-101',
    parent: 'page-100',
    cover: null,
    figure: 'img-2',
    texts: {
      de: {
        slug: 'erste-schritte',
        title: 'Erste Schritte',
        html: '<p>Zurück zum <a href="legacy:page:page-100">Handbuch</a>.</p><p>Der Aufbau im Überblick:</p>',
        figureAlt: 'Schema des Aufbaus',
      },
    },
  },
]

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function recordOf(value: unknown, what: string): Json {
  if (!isRecord(value)) throw new Error(`${what}: expected an object`)
  return value
}

function listOf(value: unknown, what: string): Json[] {
  if (!Array.isArray(value)) throw new Error(`${what}: expected a list`)
  return value.map((entry) => recordOf(entry, what))
}

function textOf(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Error(`${what}: expected a string`)
  return value
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (!isRecord(value)) return JSON.stringify(value) ?? 'null'
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
    .join(',')}}`
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function until(what: string, check: () => Promise<boolean>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`${what} did not happen within ${timeoutMs} ms`)
    await pause(250)
  }
}

function gradientPng(from: Rgb, to: Rgb, width = 640, height = 400): Buffer {
  const rows: Buffer[] = []
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3)
    for (let x = 0; x < width; x += 1) {
      const t = (x + y) / (width + height)
      for (let c = 0; c < 3; c += 1) row[1 + x * 3 + c] = Math.round(from[c]! + (to[c]! - from[c]!) * t)
    }
    rows.push(row)
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const checksum = Buffer.alloc(4)
    checksum.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, checksum])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

interface Answer {
  status: number
  body: unknown
  text: string
}

class Client {
  token: string | null = null
  readonly baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  async request(method: string, path: string, body?: unknown, form?: FormData): Promise<Answer> {
    for (let attempt = 1; ; attempt += 1) {
      const headers: Record<string, string> = {}
      if (this.token !== null) headers.authorization = `Bearer ${this.token}`
      if (body !== undefined) headers['content-type'] = 'application/json'
      const response = await fetch(`${this.baseUrl}/api${path}`, {
        method,
        headers,
        body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      })
      if ((response.status === 429 || response.status === 503) && attempt < MAX_ATTEMPTS) {
        const seconds = Number(response.headers.get('retry-after') ?? '1')
        await pause(Math.min(Number.isFinite(seconds) && seconds > 0 ? seconds : 1, 30) * 1000)
        continue
      }
      const text = await response.text()
      let parsed: unknown
      try {
        parsed = text === '' ? {} : JSON.parse(text)
      } catch {
        parsed = {}
      }
      return { status: response.status, body: parsed, text }
    }
  }

  async call(method: string, path: string, body?: unknown, form?: FormData): Promise<unknown> {
    const answer = await this.request(method, path, body, form)
    if (answer.status >= 400)
      throw new Error(`${method} ${path} answered ${answer.status}: ${answer.text.slice(0, 400)}`)
    return answer.body
  }

  async record(method: string, path: string, body?: unknown): Promise<Json> {
    return recordOf(await this.call(method, path, body), `${method} ${path}`)
  }

  async login(username: string, password: string, code: string | undefined): Promise<void> {
    const session = await this.record(
      'POST',
      '/login',
      code === undefined ? { username, password } : { username, password, code },
    )
    this.token = textOf(session.token, 'POST /login token')
  }
}

function legacyHtml(html: string, pageIds: Record<string, string> | null): string {
  return html.replace(/<a href="legacy:page:([^"]+)">(.*?)<\/a>/g, (_match, legacyId: string, label: string) => {
    if (pageIds === null) return label
    const id = pageIds[legacyId]
    if (id === undefined) throw new Error(`a link points to the legacy page ${legacyId}, which was not imported`)
    return `<a href="kestrel:pages:${id}">${label}</a>`
  })
}

function bodyOf(
  page: LegacyPage,
  locale: Locale,
  mediaIds: Record<string, string>,
  pageIds: Record<string, string> | null,
): Json[] {
  const text = page.texts[locale]
  if (text === undefined) throw new Error(`page ${page.legacyId} has no ${locale} text`)
  const blocks: Json[] = [{ id: 'text', type: 'prose', props: { body: legacyHtml(text.html, pageIds) } }]
  if (page.figure !== null) {
    const media = mediaIds[page.figure]
    if (media === undefined)
      throw new Error(`page ${page.legacyId} uses the legacy image ${page.figure}, which was not imported`)
    blocks.push({ id: 'figure', type: 'image', props: { image: media, alt: text.figureAlt ?? '' } })
  }
  return blocks
}

function parentsFirst(pages: readonly LegacyPage[]): LegacyPage[] {
  const ordered: LegacyPage[] = []
  const placed = new Set<string>()
  const waiting = [...pages]
  while (waiting.length > 0) {
    const next = waiting.findIndex((page) => page.parent === null || placed.has(page.parent))
    if (next < 0) throw new Error('the legacy pages contain a parent that is missing or a cycle')
    const [page] = waiting.splice(next, 1)
    ordered.push(page!)
    placed.add(page!.legacyId)
  }
  return ordered
}

async function waitForVariants(client: Client, id: string): Promise<void> {
  await until(
    `the variants of media ${id}`,
    async () => {
      const item = await client.record('GET', `/media/${id}`)
      return item.available !== false && Array.isArray(item.variants) && item.variants.length > 0
    },
    VARIANT_DEADLINE_MS,
  )
}

async function importMedia(client: Client): Promise<Record<string, string>> {
  const ids: Record<string, string> = {}
  for (const image of LEGACY_IMAGES) {
    const form = new FormData()
    form.append(
      'file',
      new Blob([new Uint8Array(gradientPng(image.from, image.to))], { type: 'image/png' }),
      image.filename,
    )
    form.append('folder', MEDIA_FOLDER)
    const item = recordOf(await client.call('POST', '/media', undefined, form), `upload of ${image.filename}`)
    ids[image.legacyId] = textOf(item.id, `upload of ${image.filename} id`)
  }
  for (const id of Object.values(ids)) await waitForVariants(client, id)
  return ids
}

async function pagePaths(client: Client): Promise<Map<string, string>> {
  const byPath = new Map<string, string>()
  for (const entry of listOf(await client.call('GET', '/admin/pages/tree'), 'GET /admin/pages/tree')) {
    const paths = entry.paths
    const path = isRecord(paths) ? paths[DEFAULT_LOCALE] : null
    if (typeof path === 'string') byPath.set(path, textOf(entry.id, 'tree entry id'))
  }
  return byPath
}

function versionOf(record: Json): string {
  return `?expectedUpdatedAt=${typeof record.updatedAt === 'number' ? record.updatedAt : 0}`
}

async function translatedLocales(client: Client, id: string): Promise<Set<string>> {
  const page = await client.record('GET', `/admin/pages/${id}`)
  const translations = recordOf(page._translations, 'page _translations')
  return new Set(
    Object.entries(translations)
      .filter(([, present]) => present === true)
      .map(([locale]) => locale),
  )
}

interface Counts {
  pages: number
  translations: number
  bodies: number
  navigation: number
}

async function importPages(
  client: Client,
  mediaIds: Record<string, string>,
  counts: Counts,
): Promise<Record<string, string>> {
  const idByPath = await pagePaths(client)
  const pathByLegacy = new Map<string, string>()
  const pageIds: Record<string, string> = {}
  for (const page of parentsFirst(LEGACY_PAGES)) {
    const main = page.texts[DEFAULT_LOCALE]
    if (main === undefined) throw new Error(`page ${page.legacyId} has no ${DEFAULT_LOCALE} text`)
    const parentPath = page.parent === null ? '' : (pathByLegacy.get(page.parent) ?? '')
    const path = `${parentPath}/${main.slug}`
    pathByLegacy.set(page.legacyId, path)

    let id = idByPath.get(path)
    let present: Set<string>
    if (id === undefined) {
      const fields: Json = {
        locale: DEFAULT_LOCALE,
        slug: main.slug,
        title: main.title,
        status: 'published',
        body: bodyOf(page, DEFAULT_LOCALE, mediaIds, null),
      }
      if (page.parent !== null) fields.parent = pageIds[page.parent]
      if (page.cover !== null) fields.shareImage = mediaIds[page.cover]
      const created = await client.record('POST', '/pages', fields)
      id = textOf(created.id, 'POST /pages id')
      present = new Set([DEFAULT_LOCALE])
      counts.pages += 1
    } else {
      present = await translatedLocales(client, id)
    }
    pageIds[page.legacyId] = id

    for (const locale of LOCALES) {
      const text = page.texts[locale]
      if (locale === DEFAULT_LOCALE || text === undefined || present.has(locale)) continue
      const current = await client.record('GET', `/admin/pages/${id}`)
      await client.call('PATCH', `/pages/${id}${versionOf(current)}`, {
        locale,
        slug: text.slug,
        title: text.title,
        status: 'published',
        body: bodyOf(page, locale, mediaIds, null),
      })
      counts.translations += 1
    }
  }
  return pageIds
}

async function writeLinkedBodies(
  client: Client,
  mediaIds: Record<string, string>,
  pageIds: Record<string, string>,
  counts: Counts,
  overwriteExisting: boolean,
): Promise<void> {
  for (const page of LEGACY_PAGES) {
    const id = pageIds[page.legacyId]
    if (id === undefined) throw new Error(`page ${page.legacyId} has no id`)
    for (const locale of LOCALES) {
      if (page.texts[locale] === undefined) continue
      const wanted = bodyOf(page, locale, mediaIds, pageIds)
      const stored = await client.record('GET', `/admin/pages/${id}?locale=${locale}`)
      if (stableJson(stored.body) === stableJson(wanted)) continue
      const written = stableJson(stored.body) === stableJson(bodyOf(page, locale, mediaIds, null))
      if (!written && !overwriteExisting) {
        throw new Error(
          `the page ${page.legacyId} (${locale}) at its path holds a body this import did not write; set overwriteExisting to replace it`,
        )
      }
      await client.call('PATCH', `/pages/${id}${versionOf(stored)}`, { locale, body: wanted })
      counts.bodies += 1
    }
  }
}

function withoutResolution(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutResolution)
  if (!isRecord(value)) return value
  const internal = value.type === 'internal'
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(internal && (key === 'path' || key === 'broken')))
      .map(([key, entry]) => [key, withoutResolution(entry)]),
  )
}

function linksTo(entries: unknown, id: string): boolean {
  if (!Array.isArray(entries)) return false
  return entries.some(
    (entry) => isRecord(entry) && ((isRecord(entry.link) && entry.link.id === id) || linksTo(entry.children, id)),
  )
}

async function addNavigation(client: Client, pageIds: Record<string, string>, counts: Counts): Promise<void> {
  for (const locale of LOCALES) {
    const current = await client.record('GET', `/settings?locale=${locale}`)
    const fields: Json = {}
    for (const [key, value] of Object.entries(current)) {
      if (!key.startsWith('_') && key !== 'id' && key !== 'createdAt' && key !== 'updatedAt')
        fields[key] = withoutResolution(value)
    }
    const navigation: Json[] =
      fields.navigation === null || fields.navigation === undefined
        ? []
        : listOf(fields.navigation, `navigation (${locale})`)
    let changed = false
    for (const page of LEGACY_PAGES) {
      const label = page.texts[locale]?.navigationLabel
      const id = pageIds[page.legacyId]
      if (label === undefined || id === undefined || linksTo(navigation, id)) continue
      navigation.push({ label, link: { type: 'internal', collection: 'pages', id } })
      changed = true
    }
    if (!changed) continue
    if (fields.title === null || fields.title === undefined) fields.title = FALLBACK_SITE_TITLE[locale]
    await client.call('PUT', `/settings${versionOf(current)}`, { ...fields, locale, navigation })
    counts.navigation += 1
  }
}

async function failedRenders(client: Client, pageIds: Record<string, string>): Promise<string[]> {
  const failures: string[] = []
  for (const id of Object.values(pageIds)) {
    for (const entry of listOf(
      await client.call('GET', `/admin/publish-status/pages/${id}`),
      `publish status of ${id}`,
    )) {
      if (entry.state === 'error' || entry.staleFailed === true) {
        failures.push(
          `${String(entry.path ?? id)} (${String(entry.locale)}): ${String(entry.error ?? entry.staleError ?? 'render failed')}`,
        )
      }
    }
  }
  return failures
}

async function publishAll(client: Client, pageIds: Record<string, string>): Promise<boolean> {
  const answer = await client.request('POST', '/admin/publish-all/pages')
  if (answer.status === 404) return false
  if (answer.status >= 400)
    throw new Error(`POST /admin/publish-all/pages answered ${answer.status}: ${answer.text.slice(0, 400)}`)
  let quiet = 0
  await until(
    'the publish queue to settle',
    async () => {
      const status = await client.record('GET', '/admin/publish-status/pages')
      if (typeof status.failed === 'number' && status.failed > 0) {
        const failures = await failedRenders(client, pageIds)
        if (failures.length > 0) throw new Error(`a page could not be rendered: ${failures.join('; ')}`)
      }
      quiet = status.stale === 0 && status.rendering === 0 ? quiet + 1 : 0
      return quiet >= 3
    },
    PUBLISH_DEADLINE_MS,
  )
  return true
}

/** Where the target site runs and who may write to it. */
export interface ImportOptions {
  /** Origin of the site, without `/api`, for example `http://127.0.0.1:3000`. */
  baseUrl: string
  username: string
  password: string
  /** A current one-time code or a recovery code, for an account with a second factor. */
  code?: string
  /** Replaces the body of a page that already exists at its path even when this import did not write it. Without it such a page stops the import. */
  overwriteExisting?: boolean
  /** Receives one line per phase. */
  log?: (message: string) => void
}

/** What one run wrote, keyed by the ids of the legacy records. A repeated run reports zero for every count. */
export interface ImportReport {
  /** Legacy image id to media id. */
  media: Record<string, string>
  /** Legacy page id to page id. */
  pages: Record<string, string>
  /** Pages created. */
  createdPages: number
  /** Translations added to existing pages. */
  addedTranslations: number
  /** Page bodies rewritten with the final links. */
  rewrittenBodies: number
  /** Locales whose navigation gained an entry. */
  extendedNavigations: number
  /** Whether the pages were queued for a fresh render; false when the site has no static delivery. */
  published: boolean
}

/**
 * Imports the legacy handbook defined in this file into a running kestrel-web site and can be run again
 * without creating anything twice: media upload is idempotent for the same folder, name and bytes,
 * and pages are found again by their public path.
 */
export async function importContent(options: ImportOptions): Promise<ImportReport> {
  const log = options.log ?? ((): void => undefined)
  const client = new Client(options.baseUrl)
  const counts: Counts = { pages: 0, translations: 0, bodies: 0, navigation: 0 }

  await client.login(options.username, options.password, options.code)
  log('signed in')
  const media = await importMedia(client)
  log(`media: ${Object.keys(media).length}`)
  const pages = await importPages(client, media, counts)
  log(`pages: ${counts.pages} created, ${counts.translations} translations added`)
  await writeLinkedBodies(client, media, pages, counts, options.overwriteExisting === true)
  log(`bodies rewritten: ${counts.bodies}`)
  await addNavigation(client, pages, counts)
  log(`navigation extended: ${counts.navigation}`)
  const published = await publishAll(client, pages)
  log(published ? 'published' : 'no static delivery, nothing to publish')

  return {
    media,
    pages,
    createdPages: counts.pages,
    addedTranslations: counts.translations,
    rewrittenBodies: counts.bodies,
    extendedNavigations: counts.navigation,
    published,
  }
}

async function main(): Promise<void> {
  const env = process.env
  const baseUrl = env.KESTREL_IMPORT_URL
  const username = env.KESTREL_IMPORT_USERNAME
  const password = env.KESTREL_IMPORT_PASSWORD
  if (baseUrl === undefined || username === undefined || password === undefined) {
    throw new Error(
      'set KESTREL_IMPORT_URL, KESTREL_IMPORT_USERNAME and KESTREL_IMPORT_PASSWORD (and KESTREL_IMPORT_CODE for an account with a second factor)',
    )
  }
  const report = await importContent({
    baseUrl,
    username,
    password,
    ...(env.KESTREL_IMPORT_CODE === undefined ? {} : { code: env.KESTREL_IMPORT_CODE }),
    log: (message) => console.log(message),
  })
  console.log(JSON.stringify(report, null, 2))
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
