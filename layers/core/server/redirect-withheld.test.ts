import { existsSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp, toNodeListener } from 'h3'
import { boot, defineConfig, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import { setNuxtRenderer } from '@michaelthielemann/kestrel-renderer-nuxt'
import { presetModules } from '#kestrel/modules'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature } from '#kestrel/pipelines'
import fieldTypes from '../../../playground/shared/field-types'
import { contentModel, contentTypes } from '../../../playground/shared/model'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'
const SITE_URL = 'https://www.example.test'

function objectField(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

async function until(check: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const deadline = Date.now() + 20_000
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`)
    await new Promise((done) => setTimeout(done, 100))
  }
}

describe.each([
  ['keep', 'in the request'],
  ['remove', 'in the request'],
  ['keep', 'through the events queue'],
  ['remove', 'through the events queue'],
] as const)(
  'a redirect rule over a delivered page, with redirectedFiles %s, events delivered %s',
  (redirectedFiles, delivered) => {
    let appRoot = ''
    let kestrel: Kestrel | undefined
    let server: Server | undefined
    let base = ''
    let token = ''
    let pageId = ''

    const exported = () => join(appRoot, 'blobs', 'site', 'ueber-uns', 'index.html')
    const sitemap = () => join(appRoot, 'blobs', 'site', 'sitemap.xml')
    const listed = () => existsSync(sitemap()) && readFileSync(sitemap(), 'utf8').includes(`<loc>${SITE_URL}/ueber-uns`)

    async function call(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
      const headers: Record<string, string> = {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      }
      const response = await fetch(`${base}/api${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      const text = await response.text()
      return { status: response.status, json: text === '' ? undefined : JSON.parse(text) }
    }

    async function renderPage(path: string): Promise<Response> {
      const response = await fetch(`${base}/api/site${path}`)
      if (!response.ok) return new Response('not found', { status: response.status })
      const redirect = objectField(await response.json(), 'redirect')
      if (redirect !== undefined)
        return new Response(null, {
          status: Number(objectField(redirect, 'status')),
          headers: { location: String(objectField(redirect, 'to')) },
        })
      const html = `<!doctype html><html><head></head><body>${path}<script id="__NUXT_DATA__" type="application/json">[]</script></body></html>`
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    }

    async function delivery(): Promise<unknown> {
      const answer = await call('GET', `/admin/publish-status/pages/${pageId}`)
      const rows = Array.isArray(answer.json) ? (answer.json as unknown[]) : []
      return rows.find((row) => objectField(row, 'path') === '/ueber-uns')
    }

    async function saveRules(rules: { from: string; to: string; status: string }[]): Promise<void> {
      const current = await call('GET', '/redirects')
      const expectedUpdatedAt = objectField(current.json, 'updatedAt')
      const saved = await call(
        'PUT',
        `/redirects?expectedUpdatedAt=${typeof expectedUpdatedAt === 'number' ? expectedUpdatedAt : 0}`,
        { rules },
      )
      expect(saved.status, JSON.stringify(saved.json)).toBe(200)
    }

    beforeAll(async () => {
      appRoot = tempDir('kestrel-web-redirect-withheld-')
      process.env.KESTREL_APP_ROOT = appRoot
      process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
        new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
      )
      vi.stubEnv('NUXT_PUBLIC_SITE_URL', SITE_URL)
      setNuxtRenderer({ fetch: renderPage, dev: false, baseURL: '/' })
      const queued = delivered === 'through the events queue'
      const features: Feature[] = ['delivery', 'redirects', 'sanitizeSvg', ...(queued ? ['eventsQueue' as const] : [])]
      const modules = presetModuleConfig({
        dataDir: appRoot,
        blobstore: {
          use: '@michaelthielemann/kestrel-blobstore-filesystem',
          config: { root: resolve(appRoot, 'blobs') },
        },
        model: contentModel,
        features,
        fieldTypes,
        roles: { roles: { admin: ['*'] }, anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read'] },
        bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
        robots: { policy: 'allow' },
        redirectedFiles,
        ...(queued ? { eventsQueue: { pollMs: 50 } } : {}),
      })
      const preset = definePreset({ modules, features, collections: contentTypes, fieldTypes })
      const config = defineConfig({ modules, triggers: preset.triggers, http: null })
      kestrel = await boot({
        config,
        modules: presetModules(config.modules),
        pipelines: preset.pipelines,
        logger: silentLogger,
      })
      await kestrel.start()
      const app = createApp()
      app.use(createKestrelHandler(kestrel, { mountPath: '/api' }))
      server = createServer(toNodeListener(app))
      await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done))
      const address = server.address()
      base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`
      const login = await fetch(`${base}/api/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'change-me' }),
      })
      token = String(objectField(await login.json(), 'token'))
    }, 60_000)

    afterAll(async () => {
      await new Promise<void>((done) => {
        server?.closeAllConnections()
        server?.close(() => done())
      })
      await kestrel?.stop()
      vi.unstubAllEnvs()
      delete process.env.KESTREL_APP_ROOT
      delete process.env.KESTREL_BLOCK_SCHEMA
      rmSync(appRoot, { recursive: true, force: true })
    })

    it('withholds the page while the rule covers it and delivers it again once the rule is gone', async () => {
      const created = await call('POST', '/pages', {
        locale: 'de',
        slug: 'ueber-uns',
        title: 'Über uns',
        status: 'published',
        body: [],
      })
      expect(created.status, JSON.stringify(created.json)).toBe(200)
      pageId = String(objectField(created.json, 'id'))
      await until(
        async () => objectField(await delivery(), 'state') === 'live' && existsSync(exported()) && listed(),
        'the first delivery',
      )

      await saveRules([{ from: '/ueber-uns', to: '/team', status: '301' }])
      await until(
        async () => objectField(await delivery(), 'state') === 'withheld' && !listed(),
        'the redirected state',
      )
      expect(objectField(await delivery(), 'withheld')).toEqual({
        reason: 'redirected',
        target: '/team',
        filesKept: redirectedFiles === 'keep',
      })
      expect(existsSync(exported())).toBe(redirectedFiles === 'keep')
      const stale = await call('GET', '/admin/publish-status/pages')
      expect(objectField(stale.json, 'failed')).toBe(0)
      expect(objectField(objectField(stale.json, 'withheld'), 'redirected')).toBe(1)

      await saveRules([])
      await until(
        async () => objectField(await delivery(), 'state') === 'live' && existsSync(exported()) && listed(),
        'the delivery after the rule was removed',
      )
    }, 90_000)
  },
)
