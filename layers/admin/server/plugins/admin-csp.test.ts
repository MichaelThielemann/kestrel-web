import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const project = vi.hoisted(() => ({ warn: vi.fn<(message: string) => void>() }))

vi.mock('#kestrel/consumer-logger', () => ({
  default: {
    step: () => undefined,
    info: () => undefined,
    error: () => undefined,
    warn: (message: string) => {
      project.warn(message)
    },
  },
}))

interface HtmlContext {
  htmlAttrs: string[]
  head: string[]
  bodyAttrs: string[]
  bodyPrepend: string[]
  body: string[]
  bodyAppend: string[]
}

interface FakeEvent {
  path: string
  headers: Map<string, string | string[]>
  context: Record<string, unknown>
}

type RenderHtml = (html: HtmlContext, extra: { event: FakeEvent }) => void
type Plugin = (nitro: { hooks: { hook: (name: string, handler: RenderHtml) => void } }) => void

function isPlugin(value: unknown): value is Plugin {
  return typeof value === 'function'
}

const SHELL_HEAD = [
  '<meta charset="utf-8">',
  '<link rel="stylesheet" href="https://fonts.example.com/css2?family=Inter" crossorigin>',
  '<link rel="modulepreload" crossorigin href="/_nuxt/entry.js">',
  '<script type="importmap">{"imports":{"#entry":"/_nuxt/entry.js"}}</script>',
  '<script type="module" src="/_nuxt/entry.js" crossorigin></script>',
  '<script src="https://analytics.example.com/tag.js" nonce="stale"></script>',
].join('')
const SHELL_BODY_APPEND =
  '<script type="application/json" data-nuxt-data="nuxt-app" id="__NUXT_DATA__">[{}]</script><script>window.__NUXT__={};window.__NUXT__.config={public:{}}</script>'

function shell(): HtmlContext {
  return {
    htmlAttrs: [],
    head: [SHELL_HEAD],
    bodyAttrs: [],
    bodyPrepend: ["<script>document.documentElement.dataset.theme='light'</script>"],
    body: ['<div id="__nuxt"></div>'],
    bodyAppend: [SHELL_BODY_APPEND],
  }
}

const baseURL = { value: '/' }
const adminCsp = { value: undefined as unknown }
const directives = { value: undefined as unknown }

async function loadHook(): Promise<RenderHtml> {
  const module = await import('./admin-csp')
  if (!isPlugin(module.default)) throw new Error('the plugin does not export a function')
  let renderHtml: RenderHtml | undefined
  module.default({
    hooks: {
      hook: (name, handler) => {
        if (name === 'render:html') renderHtml = handler
      },
    },
  })
  if (renderHtml === undefined) throw new Error('the plugin registers no render:html hook')
  return renderHtml
}

function render(
  hook: RenderHtml,
  path: string,
  event: FakeEvent = { path, headers: new Map(), context: {} },
): { html: HtmlContext; csp: string | undefined; event: FakeEvent } {
  const html = shell()
  hook(html, { event })
  const csp = event.headers.get('content-security-policy')
  return { html, csp: Array.isArray(csp) ? csp.at(-1) : csp, event }
}

function nonceOf(csp: string | undefined): string {
  const nonce = /'nonce-([^']+)'/.exec(csp ?? '')?.[1]
  if (nonce === undefined) throw new Error(`no nonce in ${String(csp)}`)
  return nonce
}

function adminPolicy(nonce: string): string {
  return `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`
}

function tags(html: HtmlContext, pattern: RegExp): string[] {
  return [...html.head, ...html.bodyPrepend, ...html.body, ...html.bodyAppend].flatMap(
    (chunk) => chunk.match(pattern) ?? [],
  )
}

beforeEach(() => {
  project.warn.mockClear()
})

describe('admin content security policy', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
    vi.stubGlobal('getRequestURL', (event: FakeEvent) => new URL(event.path, 'http://localhost'))
    vi.stubGlobal('setResponseHeader', (event: FakeEvent, name: string, value: string | string[]) =>
      event.headers.set(name, value),
    )
    vi.stubGlobal('getResponseHeader', (event: FakeEvent, name: string) => event.headers.get(name))
    vi.stubGlobal('useRuntimeConfig', () => ({
      app: { baseURL: baseURL.value },
      kestrel: { adminCsp: adminCsp.value, adminCspDirectives: directives.value },
    }))
    baseURL.value = '/'
    adminCsp.value = 'enforce'
    directives.value = ''
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends a nonce policy for scripts, plugins, the base URL and framing on every admin route', async () => {
    const hook = await loadHook()
    for (const path of [
      '/admin',
      '/admin/',
      '/admin/login',
      '/admin/pages/home?tab=seo',
      '/Admin/login',
      '/ADMIN/pages',
    ]) {
      const { csp } = render(hook, path)
      expect(csp, path).toBe(adminPolicy(nonceOf(csp)))
    }
  })

  it('leaves styles and every other fetch unrestricted', async () => {
    const { csp } = render(await loadHook(), '/admin')
    expect(csp).not.toMatch(/style-src|default-src/)
  })

  it('draws a new nonce for every answer', async () => {
    const hook = await loadHook()
    const nonces = new Set(Array.from({ length: 5 }, () => nonceOf(render(hook, '/admin/login').csp)))
    expect(nonces.size).toBe(5)
    for (const nonce of nonces) expect(Buffer.from(nonce, 'base64')).toHaveLength(16)
  })

  it('puts the nonce on every script of the shell, replacing one a tag already had', async () => {
    const { html, csp } = render(await loadHook(), '/admin/login')
    const nonce = nonceOf(csp)
    const scripts = tags(html, /<script[\s>][^>]*>/g)
    expect(scripts).toHaveLength(6)
    for (const script of scripts) expect(script.match(/\snonce="[^"]*"/g), script).toEqual([` nonce="${nonce}"`])
    expect(html.head.join('')).toContain(
      `<script nonce="${nonce}" src="https://analytics.example.com/tag.js"></script>`,
    )
  })

  it('puts the nonce on module preloads and not on stylesheets', async () => {
    const { html, csp } = render(await loadHook(), '/admin')
    const nonce = nonceOf(csp)
    expect(tags(html, /<link[^>]*>/g)).toEqual([
      '<link rel="stylesheet" href="https://fonts.example.com/css2?family=Inter" crossorigin>',
      `<link nonce="${nonce}" rel="modulepreload" crossorigin href="/_nuxt/entry.js">`,
    ])
  })

  it('keeps the content of the scripts', async () => {
    const { html } = render(await loadHook(), '/admin')
    expect(html.bodyAppend.join('')).toMatch(
      /<script nonce="[^"]+">window\.__NUXT__=\{\};window\.__NUXT__\.config=\{public:\{\}\}<\/script>$/,
    )
    expect(html.body).toEqual(['<div id="__nuxt"></div>'])
  })

  it("matches the admin below the app's base URL", async () => {
    const hook = await loadHook()
    baseURL.value = '/site/'
    expect(render(hook, '/site/admin/login').csp).toMatch(/^script-src 'nonce-/)
    expect(render(hook, '/site/Admin').csp).toMatch(/^script-src 'nonce-/)
    expect(render(hook, '/site/pages').csp).toBeUndefined()
    expect(render(hook, '/site/administration').csp).toBeUndefined()
    expect(render(hook, '/siteadmin').csp).toBeUndefined()
    expect(render(hook, '/site//admin').csp).toMatch(/^script-src 'nonce-/)
    baseURL.value = '/site'
    expect(render(hook, '/siteadmin/login').csp).toBeUndefined()
    expect(render(hook, '/site//admin/login').csp).toMatch(/^script-src 'nonce-/)
  })

  it('matches a percent-encoded admin path, and a malformed escape without throwing', async () => {
    const hook = await loadHook()
    for (const path of ['/%61dmin/login', '/admin%2Flogin', '/admin%2flogin', '/admin/%E0%A4%A', '/%41DMIN'])
      expect(render(hook, path).csp, path).toMatch(/^script-src 'nonce-/)
    for (const path of ['/%E0%A4%A/admin', '/%61dministration']) expect(render(hook, path).csp, path).toBeUndefined()
  })

  it('forbids caching the admin page', async () => {
    const { event } = render(await loadHook(), '/admin/login')
    expect(event.headers.get('cache-control')).toBe('no-store')
    expect(render(await loadHook(), '/en').event.headers.get('cache-control')).toBeUndefined()
  })

  it('sends its policy next to one the project set, not in place of it', async () => {
    const hook = await loadHook()
    const event: FakeEvent = {
      path: '/admin',
      headers: new Map([['content-security-policy', "img-src 'self'"]]),
      context: {},
    }
    const { csp } = render(hook, '/admin', event)
    expect(event.headers.get('content-security-policy')).toEqual(["img-src 'self'", adminPolicy(nonceOf(csp))])
  })

  it('replaces its own policy when the page is rendered again for the same answer', async () => {
    const hook = await loadHook()
    const event: FakeEvent = {
      path: '/admin',
      headers: new Map([['content-security-policy', "img-src 'self'"]]),
      context: {},
    }
    render(hook, '/admin', event)
    const { html, csp } = render(hook, '/admin', event)
    expect(event.headers.get('content-security-policy')).toEqual(["img-src 'self'", adminPolicy(nonceOf(csp))])
    expect(html.head.join('')).toContain(`nonce="${nonceOf(csp)}"`)

    const alone: FakeEvent = { path: '/admin', headers: new Map(), context: {} }
    render(hook, '/admin', alone)
    const again = render(hook, '/admin', alone).csp
    expect(alone.headers.get('content-security-policy')).toBe(adminPolicy(nonceOf(again)))
  })

  it('leaves the site, the preview and paths that only start like the admin untouched', async () => {
    const hook = await loadHook()
    for (const path of ['/', '/en', '/_preview/anything', '/administration', '/api/admin/schema']) {
      const { html, csp } = render(hook, path)
      expect(csp, path).toBeUndefined()
      expect(html, path).toEqual(shell())
    }
  })
})

describe('admin content security policy directives of the project', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
    vi.stubGlobal('getRequestURL', (event: FakeEvent) => new URL(event.path, 'http://localhost'))
    vi.stubGlobal('setResponseHeader', (event: FakeEvent, name: string, value: string | string[]) =>
      event.headers.set(name, value),
    )
    vi.stubGlobal('getResponseHeader', (event: FakeEvent, name: string) => event.headers.get(name))
    vi.stubGlobal('useRuntimeConfig', () => ({
      app: { baseURL: '/' },
      kestrel: { adminCsp: adminCsp.value, adminCspDirectives: directives.value },
    }))
    adminCsp.value = 'enforce'
    directives.value = ''
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('adds no directive while the setting is empty or missing', async () => {
    const { adminCspDirectives } = await import('./admin-csp')
    for (const value of [undefined, null, '', ' ; ', ';'])
      expect(adminCspDirectives(value), String(value)).toBeUndefined()
  })

  it("appends the configured directives after the layer's own, normalised", async () => {
    directives.value =
      " default-src 'self';  style-src 'self' 'unsafe-inline'   https://fonts.googleapis.com ; font-src https://fonts.gstatic.com; "
    const { csp } = render(await loadHook(), '/admin/login')
    expect(csp).toBe(
      `${adminPolicy(nonceOf(csp))}; default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com`,
    )
  })

  it('appends them to the report-only policy as well', async () => {
    adminCsp.value = 'report-only'
    directives.value = "default-src 'self'"
    const event: FakeEvent = { path: '/admin', headers: new Map(), context: {} }
    ;(await loadHook())(shell(), { event })
    expect(String(event.headers.get('content-security-policy-report-only'))).toMatch(/; default-src 'self'$/)
  })

  it('stops the start on a directive the layer sets itself, on a directive named twice and on a line break', async () => {
    const { adminCspDirectives } = await import('./admin-csp')
    for (const name of [
      'script-src',
      'Script-Src',
      'script-src-elem',
      'script-src-attr',
      'object-src',
      'base-uri',
      'frame-ancestors',
    ]) {
      expect(() => adminCspDirectives(`default-src 'self'; ${name} 'self'`), name).toThrow(
        `may not set ${name.toLowerCase()}, which the layer's policy sets itself`,
      )
    }
    expect(() => adminCspDirectives("img-src 'self'; img-src data:")).toThrow('names img-src twice')
    expect(() => adminCspDirectives("default-src 'self'\nstyle-src 'self'")).toThrow(
      'may only hold characters a response header can carry',
    )
    directives.value = "script-src 'unsafe-inline'"
    await expect(loadHook()).rejects.toThrow('may not set script-src')
  })
})

describe('admin content security policy mode', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
    vi.stubGlobal('getRequestURL', (event: FakeEvent) => new URL(event.path, 'http://localhost'))
    vi.stubGlobal('setResponseHeader', (event: FakeEvent, name: string, value: string | string[]) =>
      event.headers.set(name, value),
    )
    vi.stubGlobal('getResponseHeader', (event: FakeEvent, name: string) => event.headers.get(name))
    vi.stubGlobal('useRuntimeConfig', () => ({ app: { baseURL: '/' }, kestrel: { adminCsp: adminCsp.value } }))
    adminCsp.value = 'enforce'
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reads the mode, and falls back to enforce for anything else', async () => {
    const { adminCspMode } = await import('./admin-csp')
    expect(adminCspMode('enforce')).toBe('enforce')
    expect(adminCspMode('report-only')).toBe('report-only')
    expect(adminCspMode(' Off ')).toBe('off')
    for (const value of [undefined, null, '', 'enforced', 'false', 0, 'report_only'])
      expect(adminCspMode(value), String(value)).toBe('enforce')
  })

  it('warns when the mode is not enforce or the value is not a mode, and stays quiet otherwise', async () => {
    const { adminCspStartupWarning } = await import('./admin-csp')
    expect(adminCspStartupWarning('enforce')).toBeUndefined()
    expect(adminCspStartupWarning(undefined)).toBeUndefined()
    expect(adminCspStartupWarning('')).toBeUndefined()
    expect(adminCspStartupWarning('report-only')).toContain('report-only')
    expect(adminCspStartupWarning('off')).toContain('off')
    expect(adminCspStartupWarning('enforced')).toContain('"enforced"')
  })

  it('sends the same policy as report-only in report-only mode, with the nonce and no-store, and no enforcing header', async () => {
    adminCsp.value = 'report-only'
    const event: FakeEvent = { path: '/admin/login', headers: new Map(), context: {} }
    const html = shell()
    ;(await loadHook())(html, { event })
    const policy = event.headers.get('content-security-policy-report-only')
    expect(policy).toBe(adminPolicy(nonceOf(typeof policy === 'string' ? policy : undefined)))
    expect(event.headers.get('content-security-policy')).toBeUndefined()
    expect(event.headers.get('cache-control')).toBe('no-store')
    expect(html.head.join('')).toContain(`nonce="${nonceOf(typeof policy === 'string' ? policy : undefined)}"`)
  })

  it('sends no policy, no nonce and no cache header in off mode, and says so at the start', async () => {
    adminCsp.value = 'off'
    const warn = project.warn
    const event: FakeEvent = { path: '/admin/login', headers: new Map(), context: {} }
    const html = shell()
    const module = await import('./admin-csp')
    if (!isPlugin(module.default)) throw new Error('the plugin does not export a function')
    const hooks: string[] = []
    module.default({
      hooks: {
        hook: (name) => {
          hooks.push(name)
        },
      },
    })
    expect(hooks).toEqual([])
    expect(event.headers.size).toBe(0)
    expect(html).toEqual(shell())
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain('off')
  })

  it('enforces an unknown value and warns about it', async () => {
    adminCsp.value = 'enforced'
    const warn = project.warn
    const { csp } = render(await loadHook(), '/admin/login')
    expect(csp).toBe(adminPolicy(nonceOf(csp)))
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('does not warn when the policy is enforced', async () => {
    const warn = project.warn
    await loadHook()
    expect(warn).not.toHaveBeenCalled()
  })
})
