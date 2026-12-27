import { versioned } from './__fixtures__/versioned'
import { rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp, defineEventHandler, toNodeListener, use } from 'h3'
import { boot, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import insights from '@michaelthielemann/kestrel-insights'
import { presetModules } from '#kestrel/modules'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import { servedInput } from './__fixtures__/served-input'

const ALIAS_DE = 'Startseiten-Teaser'
const ALIAS_EN = 'Homepage teaser'
const ALIAS_ABOUT = 'Team-Vorstellung'
const ALIASES = [ALIAS_DE, ALIAS_EN, ALIAS_ABOUT]

describe("a block's alias never reaches an anonymous caller, on any pipeline that returns a page", () => {
  let appRoot = ''
  let kestrel: Kestrel | undefined
  let server: Server | undefined
  let base = ''
  let pageId = ''
  let aboutId = ''

  async function call(
    method: string,
    path: string,
    token: string | undefined,
    body?: unknown,
  ): Promise<{ status: number; text: string; json: unknown }> {
    const headers: Record<string, string> = {
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    }
    const target = await versioned(method, path, (read) => call('GET', read, token))
    const response = await fetch(`${base}/api${target}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    return { status: response.status, text, json: text === '' ? undefined : JSON.parse(text) }
  }

  function expectNoAliases(text: string): void {
    for (const alias of ALIASES) expect(text).not.toContain(alias)
    expect(text).not.toContain('blockAliases')
  }

  function member(value: unknown, key: string): unknown {
    return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
  }

  async function login(username: string, password: string): Promise<string> {
    const answer = await call('POST', '/login', undefined, { username, password })
    const token: unknown =
      typeof answer.json === 'object' && answer.json !== null ? Reflect.get(answer.json, 'token') : undefined
    return String(token)
  }

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-page-privacy-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
      new URL('../pipelines/__fixtures__/pages.body.json', import.meta.url),
    )
    const { default: playground, preset } = await import('../../../playground/kestrel.config')
    const modules = presetModules(playground.modules, { '@michaelthielemann/kestrel-insights': insights })
    kestrel = await boot(
      servedInput({ config: playground, modules, pipelines: preset.pipelines, logger: silentLogger }),
    )
    await kestrel.start()
    const app = createApp()
    use(app, defineEventHandler(createKestrelHandler(kestrel, { mountPath: '/api' })))
    server = createServer(toNodeListener(app))
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    base = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}`

    const admin = await login('admin', 'change-me')
    const bodyDe = [{ id: 'b1', type: 'hero', props: {} }]
    const created = await call('POST', '/pages', admin, {
      locale: 'de',
      slug: 'home',
      title: 'Startseite',
      status: 'published',
      body: bodyDe,
      blockAliases: { de: { b1: ALIAS_DE } },
    })
    expect(created.status).toBe(200)
    pageId = typeof created.json === 'object' && created.json !== null ? String(Reflect.get(created.json, 'id')) : ''

    const bodyEn = [{ id: 'b2', type: 'hero', props: {} }]
    const updated = await call('PATCH', `/pages/${pageId}`, admin, {
      locale: 'en',
      slug: 'home',
      title: 'Home',
      status: 'published',
      body: bodyEn,
      blockAliases: { de: { b1: ALIAS_DE }, en: { b2: ALIAS_EN } },
    })
    expect(updated.status).toBe(200)

    const about = await call('POST', '/pages', admin, {
      locale: 'de',
      slug: 'about',
      title: 'Über uns',
      status: 'published',
      body: [{ id: 'b3', type: 'hero', props: {} }],
      blockAliases: { de: { b3: ALIAS_ABOUT } },
    })
    expect(about.status).toBe(200)
    aboutId = String(member(about.json, 'id'))
  }, 60_000)

  afterAll(async () => {
    server?.close()
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('answers the home page at /site with its title and no alias, with or without a trailing slash', async () => {
    for (const path of ['/site', '/site/']) {
      const answer = await call('GET', path, undefined)
      expect(answer.status, path).toBe(200)
      expect(member(answer.json, 'id'), path).toBe(pageId)
      expect(member(answer.json, 'title'), path).toBe('Startseite')
      expectNoAliases(answer.text)
    }
  })

  it('answers the English home page at /site/en and readPage with locale en with its title and no alias', async () => {
    const resolved = await call('GET', '/site/en', undefined)
    expect(resolved.status).toBe(200)
    expect(member(resolved.json, 'id')).toBe(pageId)
    expect(member(resolved.json, 'title')).toBe('Home')
    expectNoAliases(resolved.text)
    const read = await call('GET', `/pages/${pageId}?locale=en`, undefined)
    expect(read.status).toBe(200)
    expect(member(read.json, 'title')).toBe('Home')
    expectNoAliases(read.text)
  })

  it('answers a page below the root with its title and no alias, with or without a trailing slash or an empty segment', async () => {
    for (const path of ['/site/about', '/site/about/', '/site//about']) {
      const answer = await call('GET', path, undefined)
      expect(answer.status, path).toBe(200)
      expect(member(answer.json, 'id'), path).toBe(aboutId)
      expect(member(answer.json, 'title'), path).toBe('Über uns')
      expectNoAliases(answer.text)
    }
  })

  it('answers a percent-encoded /site path with the page and no alias', async () => {
    const answer = await call('GET', '/%73ite/about', undefined)
    expect(answer.status).toBe(200)
    expect(member(answer.json, 'id')).toBe(aboutId)
    expect(member(answer.json, 'title')).toBe('Über uns')
    expectNoAliases(answer.text)
  })

  it('answers /site/home, /site//home and /%73ite/home with 404 NOT_FOUND, since the home page lives at the root, and no alias', async () => {
    for (const path of ['/site/home', '/site//home', '/%73ite/home']) {
      const answer = await call('GET', path, undefined)
      expect(answer.status, path).toBe(404)
      expect(member(answer.json, 'code'), path).toBe('NOT_FOUND')
      expectNoAliases(answer.text)
    }
  })

  it('answers readPage with the page and no alias', async () => {
    for (const [id, title] of [
      [pageId, 'Startseite'],
      [aboutId, 'Über uns'],
    ]) {
      const answer = await call('GET', `/pages/${id}`, undefined)
      expect(answer.status, id).toBe(200)
      expect(member(answer.json, 'id'), id).toBe(id)
      expect(member(answer.json, 'title'), id).toBe(title)
      expectNoAliases(answer.text)
    }
  })

  it('answers listPages with both pages and no alias', async () => {
    const answer = await call('GET', '/pages', undefined)
    expect(answer.status).toBe(200)
    const items = member(answer.json, 'items')
    expect(
      Array.isArray(items) ? items.map((item) => [member(item, 'id'), member(item, 'title')]).sort() : items,
    ).toEqual(
      [
        [pageId, 'Startseite'],
        [aboutId, 'Über uns'],
      ].sort(),
    )
    expect(member(answer.json, 'total')).toBe(2)
    expectNoAliases(answer.text)
  })

  it("still gives the admin's own read of the page both locales' aliases, since saving de then en kept both", async () => {
    const admin = await login('admin', 'change-me')
    const own = await call('GET', `/pages/${pageId}`, admin)
    expect(own.text).toContain(ALIAS_DE)
    expect(own.text).toContain(ALIAS_EN)
    expect(own.status).toBe(200)
    const list = await call('GET', '/pages', admin)
    expect(list.text).toContain(ALIAS_DE)
    expect(list.text).toContain(ALIAS_EN)
    expect(list.text).toContain(ALIAS_ABOUT)
  })
})
