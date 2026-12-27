import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { boot, defineConfig, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { setNuxtRenderer } from '@michaelthielemann/kestrel-renderer-nuxt'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { ContentModelType, Feature } from '#kestrel/pipelines'
import { ADMIN_PASSWORD, ADMIN_PASSWORD_HASH } from './__fixtures__/boot-preset'
import collectionsUi from '../../../playground/shared/collections-ui'
import fieldTypes from '../../../playground/shared/field-types'
import { contentModel, contentTypes } from '../../../playground/shared/model'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const SITE_URL = 'https://www.example.test'
const GERMAN = /Unser Angebot|Ein Bericht|Kurz gesagt|Suchtitel|Suchtext/

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const teaser = { teaser: { type: 'text', localized: true } } as const
const types: Record<string, ContentModelType<string>> = {
  ...contentTypes,
  pages: { ...contentTypes.pages, fields: { ...contentTypes.pages.fields, ...teaser } },
  blog: { ...contentTypes.blog, fields: { ...contentTypes.blog.fields, ...teaser } },
}

describe('a translation whose other fields only the default language fills', () => {
  let appRoot = ''
  let kestrel: Kestrel | undefined
  let headers: Record<string, string> = {}

  const file = (...path: string[]): string => {
    const target = join(appRoot, 'blobs', 'site', ...path)
    return existsSync(target) ? readFileSync(target, 'utf8') : ''
  }

  async function run(
    pipeline: string,
    trigger: string,
    {
      signedIn,
      ...input
    }: { body?: Json; params?: Record<string, string>; query?: Record<string, string>; signedIn?: true } = {},
  ): Promise<Json> {
    const answer = await kestrel?.run(pipeline, {
      trigger: { kind: 'http', name: trigger },
      ...(signedIn === true ? { headers } : {}),
      ...input,
    })
    if (answer?.status !== 200 || !isRecord(answer.result))
      throw new Error(`${pipeline} answered ${answer?.status}: ${answer?.error}`)
    return answer.result
  }

  async function live(path: string): Promise<Json> {
    const params = { path: path.replace(/^\//, '') }
    const answer = await run('resolvePage', 'GET /site/*path', { params })
    return isRecord(answer.route) ? run('resolveBlog', 'GET /routes/blog/*path', { params }) : answer
  }

  async function renderPage(path: string): Promise<Response> {
    const page = await live(path)
    const seo = isRecord(page.seo) ? page.seo : {}
    const body = Array.isArray(page.body)
      ? page.body
          .filter(isRecord)
          .map((block) => text(block.text))
          .join(' ')
      : ''
    const robots = seo.noindex === true ? '<meta name="robots" content="noindex, nofollow">' : ''
    const html = `<!doctype html><html><head><title>${text(seo.title) || text(page.title)}</title>${robots}</head><body><main><h1>${text(page.title)}</h1><p>${text(page.teaser)}</p>${body}</main><script id="__NUXT_DATA__" type="application/json">[]</script></body></html>`
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  }

  async function translated(
    collection: 'pages' | 'blog',
    names: { create: string; update: string },
    german: Json,
    english: Json,
  ): Promise<string> {
    const { id, updatedAt } = await run(names.create, `POST /${collection}`, {
      signedIn: true,
      body: { locale: 'de', status: 'published', ...german },
    })
    await run(names.update, `PATCH /${collection}/:id`, {
      signedIn: true,
      params: { id: String(id) },
      query: { expectedUpdatedAt: String(updatedAt) },
      body: { locale: 'en', status: 'published', ...english },
    })
    return String(id)
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-page-language-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', SITE_URL)
    setNuxtRenderer({
      fetch: (path) =>
        path.startsWith('/_nuxt/')
          ? Promise.resolve(new Response('export {};', { headers: { 'content-type': 'text/javascript' } }))
          : renderPage(path),
      dev: false,
      baseURL: '/',
      buildAssets: { dir: '/_nuxt/', paths: ['entry.js'] },
    })
    const features: Feature[] = ['delivery', 'sanitizeSvg']
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { ...contentModel, types },
      features,
      collectionsUi,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'] },
      bootstrap: { username: 'admin', passwordHash: ADMIN_PASSWORD_HASH },
      robots: { policy: 'allow' },
      llms: { full: true },
      search: true,
    })
    const preset = definePreset({ modules, features, collections: types, collectionsUi, fieldTypes })
    kestrel = await boot({
      config: defineConfig({ modules, triggers: preset.triggers, http: null }),
      modules: presetModules(modules),
      pipelines: preset.pipelines,
      logger: silentLogger,
    })
    await kestrel.start()
    headers = {
      authorization: `Bearer ${text((await run('login', 'POST /login', { body: { username: 'admin', password: ADMIN_PASSWORD } })).token)}`,
    }

    const seo = { title: 'Suchtitel', description: 'Suchtext', noindex: true }
    const services = await translated(
      'pages',
      { create: 'createPage', update: 'updatePage' },
      { slug: 'leistungen', title: 'Leistungen', teaser: 'Kurz gesagt', body: [{ text: 'Unser Angebot' }], seo },
      { slug: 'services', title: 'Services' },
    )
    await run('setSettings', 'PUT /settings', {
      signedIn: true,
      query: { expectedUpdatedAt: '0' },
      body: { locale: 'de', title: 'Beispiel', mounts: { blog: services } },
    })
    await translated(
      'blog',
      { create: 'createBlog', update: 'updateBlog' },
      { slug: 'bericht', title: 'Bericht', teaser: 'Kurz gesagt', body: [{ text: 'Ein Bericht' }], seo },
      { slug: 'report', title: 'Report' },
    )
    await vi.waitFor(
      () => {
        expect(file('llms-full.txt')).toContain('/en/services/report')
        expect(file('_search', 'en.json')).toContain('/en/services/report')
      },
      { timeout: 30_000, interval: 250 },
    )
  }, 90_000)

  afterAll(async () => {
    await kestrel?.stop()
    vi.unstubAllEnvs()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it.each([
    ['a page', { path: '/en/services', title: 'Services', german: '/leistungen' }],
    [
      'an entry of a mounted collection',
      { path: '/en/services/report', title: 'Report', german: '/leistungen/bericht' },
    ],
  ])('is answered as %s with its own values and every address it has', async (_, { path, title, german }) => {
    const page = await live(path)
    expect(page).toMatchObject({
      title,
      teaser: null,
      body: null,
      seo: null,
      _translations: { de: true, en: true },
      _paths: { de: german, en: path },
    })
    expect(page).not.toHaveProperty('_locales')
    expect(await live(german)).toMatchObject({ teaser: 'Kurz gesagt', seo: { noindex: true } })
  })

  it('is exported without them and open to search engines', () => {
    for (const [path, title] of [
      ['services', 'Services'],
      ['services/report', 'Report'],
    ] as const) {
      const html = file('en', ...path.split('/'), 'index.html')
      expect(html).toContain(`<title>${title}</title>`)
      expect(html).not.toMatch(GERMAN)
      expect(html).not.toContain('noindex')
    }
    expect(file('leistungen', 'index.html')).toContain('noindex')
  })

  it('stands with its own texts in the files for search engines and the search, which leave out the hidden default language', () => {
    const locs = [...file('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => loc)
    expect(locs).toEqual([`${SITE_URL}/en/services`, `${SITE_URL}/en/services/report`])
    for (const name of ['llms.txt', 'llms-full.txt']) {
      expect(file(name)).toContain(`${SITE_URL}/en/services/report`)
      expect(file(name)).not.toMatch(GERMAN)
    }
    expect(file('_search', 'en.json')).not.toMatch(GERMAN)
    expect(file('_search', 'de.json')).not.toContain('/leistungen')
  })
})
