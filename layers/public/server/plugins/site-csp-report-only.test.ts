import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeEvent {
  path: string
  headers: Map<string, string>
}

type RenderHtml = (html: unknown, extra: { event: FakeEvent }) => void
type Plugin = (nitro: { hooks: { hook: (name: string, handler: RenderHtml) => void } }) => void

const POLICY = "default-src 'self'; img-src 'self' data:; report-uri /csp-reports"

function isPlugin(value: unknown): value is Plugin {
  return typeof value === 'function'
}

async function start(siteCspReportOnly: unknown, baseURL = '/'): Promise<RenderHtml | undefined> {
  vi.stubGlobal('useRuntimeConfig', () => ({ app: { baseURL }, kestrel: { siteCspReportOnly } }))
  const module = await import('./site-csp-report-only')
  if (!isPlugin(module.default)) throw new Error('the plugin does not export a function')
  let renderHtml: RenderHtml | undefined
  module.default({
    hooks: {
      hook: (name, handler) => {
        if (name === 'render:html') renderHtml = handler
      },
    },
  })
  return renderHtml
}

function render(hook: RenderHtml | undefined, path: string, headers: [string, string][] = []): string | undefined {
  const event: FakeEvent = { path, headers: new Map(headers) }
  hook?.({}, { event })
  return event.headers.get('content-security-policy-report-only')
}

describe('site report-only content security policy', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('defineNitroPlugin', (plugin: Plugin) => plugin)
    vi.stubGlobal('getRequestURL', (event: FakeEvent) => new URL(event.path, 'http://localhost'))
    vi.stubGlobal('setResponseHeader', (event: FakeEvent, name: string, value: string) =>
      event.headers.set(name, value),
    )
    vi.stubGlobal('getResponseHeader', (event: FakeEvent, name: string) => event.headers.get(name))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sends no header while no policy is set', async () => {
    for (const value of ['', '  ', undefined, null]) expect(await start(value), String(value)).toBeUndefined()
  })

  it("sends the policy as report-only on the site's pages and the preview", async () => {
    const hook = await start(POLICY)
    for (const path of [
      '/',
      '/en',
      '/ueber-uns/team',
      '/missing-page',
      '/_preview/anything',
      '/_preview/new?embed=1',
      '/administration',
    ])
      expect(render(hook, path), path).toBe(POLICY)
  })

  it('leaves the admin to its own policy', async () => {
    const hook = await start(POLICY)
    for (const path of ['/admin', '/admin/login', '/Admin/pages', '/%61dmin/login', '/admin%2Flogin'])
      expect(render(hook, path), path).toBeUndefined()
  })

  it("finds the admin below the app's base URL", async () => {
    const hook = await start(POLICY, '/site/')
    expect(render(hook, '/site/admin/login')).toBeUndefined()
    expect(render(hook, '/site/')).toBe(POLICY)
    expect(render(hook, '/site/_preview/anything')).toBe(POLICY)
  })

  it('trims the configured policy', async () => {
    expect(render(await start(`  ${POLICY}  `), '/')).toBe(POLICY)
  })

  it('keeps a report-only policy the app set for the page itself', async () => {
    const hook = await start(POLICY)
    expect(render(hook, '/', [['content-security-policy-report-only', "img-src 'self'"]])).toBe("img-src 'self'")
  })

  it('stops the start on a policy a response header cannot carry', async () => {
    for (const value of [
      "default-src 'self';\nscript-src 'none'",
      "default-src 'self';\rscript-src 'none'",
      'script-src \u2018self\u2019',
      "default-src 'self' \u0000",
    ]) {
      vi.resetModules()
      await expect(start(value), JSON.stringify(value)).rejects.toThrow(
        'site csp: siteCspReportOnly (NUXT_KESTREL_SITE_CSP_REPORT_ONLY) may only hold characters a response header can carry: one line, no characters beyond Latin-1',
      )
    }
  })

  it('accepts tabs and Latin-1 characters, which a response header can carry', async () => {
    expect(render(await start("default-src\t'self'; report-uri /berichte-\u00fc"), '/')).toBe(
      "default-src\t'self'; report-uri /berichte-\u00fc",
    )
  })
})
