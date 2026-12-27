import { describe, expect, it, vi } from 'vitest'
import { rendererContractTests } from '@michaelthielemann/kestrel-contracts/renderer2.contract.test'
import { expectErr, expectOk } from '@michaelthielemann/kestrel-contracts/testing/result'
import { createRendererNuxt, type Config } from './impl.ts'
import type { NuxtTarget } from './registry.ts'
import {
  BUILD_ATTRIBUTE,
  DELIVERY_ATTRIBUTE,
  RENDER_PROBLEMS_HEADER,
  STATIC_DELIVERY,
  renderFailureOf,
  type RenderProblem,
} from './static-marker.ts'

const config: Config = { assets: true }

const assetFiles: Record<string, { body: string; type: string }> = {
  '/_nuxt/a.js': { body: 'export const a=1', type: 'text/javascript' },
  '/_nuxt/builds/meta/x.json': { body: '{}', type: 'application/json' },
  '/_nuxt/logo.svg': { body: '<svg/>', type: '' },
  '/foo/_assets/a.js': { body: 'export const a=1', type: 'text/javascript' },
}

function stub(overrides: Partial<NuxtTarget> = {}): NuxtTarget {
  return {
    fetch(path) {
      const file = assetFiles[path]
      if (file) return Promise.resolve(new Response(file.body, { headers: { 'content-type': file.type } }))
      if (path === '/missing' || path === '/_nuxt/missing.js')
        return Promise.resolve(new Response('nope', { status: 404 }))
      if (path === '/unavailable' || path === '/_nuxt/unavailable.js')
        return Promise.resolve(new Response('nope', { status: 503 }))
      if (path === '/moved')
        return Promise.resolve(new Response(null, { status: 301, headers: { location: '/de/neu' } }))
      if (path === '/gone') return Promise.resolve(new Response('gone', { status: 410 }))
      return Promise.resolve(new Response(page(path), { headers: { 'content-type': 'text/html' } }))
    },
    ...overrides,
  }
}

function page(
  path: string,
  payload = '<script type="application/json" data-nuxt-data="nuxt-app" data-ssr="true" id="__NUXT_DATA__">[{"path":1},"/x"]</script>',
): string {
  return `<!DOCTYPE html><html lang="de" data-kestrel-build="b1"><head><title>t</title></head><body><div id="__nuxt">${path}</div>${payload}</body></html>`
}

function serving(html: string, overrides: Partial<NuxtTarget> = {}): NuxtTarget {
  return stub({
    fetch(path) {
      if (path.startsWith('/_nuxt/')) return stub().fetch(path)
      return Promise.resolve(new Response(html, { headers: { 'content-type': 'text/html' } }))
    },
    ...overrides,
  })
}

function renderedOutput(result: Awaited<ReturnType<ReturnType<typeof createRendererNuxt>['render']>>) {
  const out = expectOk(result)
  if (out.kind !== 'rendered') throw new Error(`expected a rendered output, got "${out.kind}"`)
  return out
}

rendererContractTests(() => Promise.resolve(createRendererNuxt(config, () => stub())), {
  withheld: ['/moved', '/gone'],
})

describe('renderer/nuxt', () => {
  const input = { type: 'pages', id: 'p1', locale: 'de', path: '/kontakt', format: 'html', document: { id: 'p1' } }
  const paths = (out: { assets?: { path: string }[] }) => (out.assets ?? []).map((a) => a.path).sort()

  it('returns RENDER_FAILED when the target is a dev server, without fetching the page', async () => {
    const fetch = vi.fn(stub().fetch)
    const result = await createRendererNuxt(config, () => stub({ dev: true, fetch })).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/production build/)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns RENDER_FAILED when the markup contains dev-server source URLs', async () => {
    const target = stub({
      fetch() {
        return Promise.resolve(
          new Response('<script type="module" src="/_nuxt/@fs/repo/app.vue?vue&type=script"></script>', {
            headers: { 'content-type': 'text/html' },
          }),
        )
      },
    })
    const result = await createRendererNuxt(config, () => target).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/production build/)
  })

  it('returns RENDER_FAILED when the page does not render', async () => {
    const result = await createRendererNuxt(config, () => stub()).render({ ...input, path: '/missing' })
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/404/)
  })

  const answering = (status: number, location?: string, overrides: Partial<NuxtTarget> = {}) =>
    stub({
      fetch: () => Promise.resolve(new Response(null, { status, headers: location === undefined ? {} : { location } })),
      ...overrides,
    })

  it('withholds a page that answers with a redirect, with the Location as the target', async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      const result = await createRendererNuxt(config, () => answering(status, '/de/kontakt')).render(input)
      expect(expectOk(result), String(status)).toEqual({
        kind: 'withheld',
        reason: 'redirected',
        target: '/de/kontakt',
      })
    }
  })

  it('keeps an absolute or external Location as the target, as answered', async () => {
    for (const location of [
      'https://www.example.test/neu',
      'https://elsewhere.example/page?from=old#top',
      '//cdn.example.test/neu',
    ]) {
      const result = await createRendererNuxt(config, () => answering(301, location)).render(input)
      expect(expectOk(result), location).toEqual({ kind: 'withheld', reason: 'redirected', target: location })
    }
  })

  it('withholds a page that answers 410 as gone', async () => {
    const result = await createRendererNuxt(config, () => answering(410)).render(input)
    expect(expectOk(result)).toEqual({ kind: 'withheld', reason: 'gone' })
  })

  it('does not fetch the build assets for a withheld page', async () => {
    for (const status of [301, 410]) {
      const fetch = vi.fn(() => Promise.resolve(new Response(null, { status, headers: { location: '/de/neu' } })))
      const target = stub({ fetch, buildAssets: { dir: '/_nuxt/', paths: ['a.js'] } })
      expectOk(await createRendererNuxt(config, () => target).render(input))
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  })

  it('keeps a redirect answer without a Location a failure', async () => {
    for (const target of [answering(302), answering(302, '')]) {
      const result = await createRendererNuxt(config, () => target).render(input)
      expect(expectErr(result, 'RENDER_FAILED').message).toBe('renderer/nuxt: /kontakt responded 302')
    }
  })

  it('names the Location target when a build asset answers with a redirect', async () => {
    const pages = stub()
    const target = stub({
      buildAssets: { dir: '/_nuxt/', paths: ['a.js'] },
      fetch: (path) => (path === '/_nuxt/a.js' ? answering(302, '/elsewhere').fetch(path) : pages.fetch(path)),
    })
    const result = await createRendererNuxt(config, () => target).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toBe(
      'renderer/nuxt: build asset /_nuxt/a.js responded 302, redirecting to /elsewhere',
    )
  })

  it('returns TRANSIENT when the page responds 502/503/504', async () => {
    const result = await createRendererNuxt(config, () => stub()).render({ ...input, path: '/unavailable' })
    expect(expectErr(result, 'TRANSIENT').message).toMatch(/503/)
  })

  it('returns TRANSIENT when the page fetch rejects', async () => {
    const target = stub({
      fetch() {
        return Promise.reject(new Error('network down'))
      },
    })
    const result = await createRendererNuxt(config, () => target).render(input)
    expect(expectErr(result, 'TRANSIENT').message).toMatch(/kontakt/)
  })

  it('returns TRANSIENT once fetchTimeoutMs passes without a response, and after 65000 ms without the option', async () => {
    vi.useFakeTimers()
    try {
      const silent = stub({ fetch: () => new Promise<Response>(() => {}) })
      let timedOut: Awaited<ReturnType<ReturnType<typeof createRendererNuxt>['render']>> | undefined
      void createRendererNuxt({ ...config, fetchTimeoutMs: 5_000 }, () => silent)
        .render(input)
        .then((result) => {
          timedOut = result
        })
      let defaulted: Awaited<ReturnType<ReturnType<typeof createRendererNuxt>['render']>> | undefined
      void createRendererNuxt(config, () => silent)
        .render(input)
        .then((result) => {
          defaulted = result
        })
      await vi.advanceTimersByTimeAsync(4_999)
      expect(timedOut).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(expectErr(timedOut!, 'TRANSIENT').message).toBe('renderer/nuxt: /kontakt did not respond within 5000 ms')
      await vi.advanceTimersByTimeAsync(59_999)
      expect(defaulted).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(expectErr(defaulted!, 'TRANSIENT').message).toBe('renderer/nuxt: /kontakt did not respond within 65000 ms')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns TRANSIENT once fetchTimeoutMs passes while the page body is still streaming', async () => {
    vi.useFakeTimers()
    try {
      const stalled = () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('<!DOCTYPE html><html>'))
            },
          }),
          { headers: { 'content-type': 'text/html' } },
        )
      const target = stub({ fetch: () => Promise.resolve(stalled()) })
      let result: Awaited<ReturnType<ReturnType<typeof createRendererNuxt>['render']>> | undefined
      void createRendererNuxt({ ...config, fetchTimeoutMs: 5_000 }, () => target)
        .render(input)
        .then((r) => {
          result = r
        })
      await vi.advanceTimersByTimeAsync(4_999)
      expect(result).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(expectErr(result!, 'TRANSIENT').message).toBe('renderer/nuxt: /kontakt did not respond within 5000 ms')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('applies fetchTimeoutMs to the build asset fetches and clears its timer when the fetch answers', async () => {
    vi.useFakeTimers()
    try {
      const pages = stub()
      const target = stub({
        buildAssets: { dir: '/_nuxt/', paths: ['a.js'] },
        fetch: (path) => (path === '/_nuxt/a.js' ? new Promise<Response>(() => {}) : pages.fetch(path)),
      })
      let result: Awaited<ReturnType<ReturnType<typeof createRendererNuxt>['render']>> | undefined
      void createRendererNuxt({ ...config, fetchTimeoutMs: 5_000 }, () => target)
        .render(input)
        .then((r) => {
          result = r
        })
      await vi.advanceTimersByTimeAsync(0)
      expect(vi.getTimerCount()).toBe(1)
      await vi.advanceTimersByTimeAsync(5_000)
      expect(expectErr(result!, 'TRANSIENT').message).toBe('renderer/nuxt: /_nuxt/a.js did not respond within 5000 ms')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns RENDER_FAILED when no Nuxt app was registered', async () => {
    const result = await createRendererNuxt(config).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/setNuxtRenderer/)
  })

  it('ships the assets named in the build manifest, falling back to a type by extension', async () => {
    const target = stub({ buildAssets: { dir: '/_nuxt/', paths: ['a.js', 'builds/meta/x.json', 'logo.svg'] } })
    const out = renderedOutput(await createRendererNuxt(config, () => target).render(input))
    expect(
      (out.assets ?? [])
        .map((a) => ({ path: a.path, contentType: a.contentType }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    ).toEqual([
      { path: '_nuxt/a.js', contentType: 'text/javascript' },
      { path: '_nuxt/builds/meta/x.json', contentType: 'application/json' },
      { path: '_nuxt/logo.svg', contentType: 'image/svg+xml' },
    ])
  })

  it('fetches pages and assets under the app baseURL but keys assets site-relative', async () => {
    const fetch = vi.fn(stub().fetch)
    const target = stub({ fetch, baseURL: '/foo/', buildAssets: { dir: '_assets', paths: ['a.js'] } })
    const out = renderedOutput(await createRendererNuxt(config, () => target).render(input))
    expect(paths(out)).toEqual(['_assets/a.js'])
    expect(fetch.mock.calls.map((call) => call[0])).toEqual(['/foo/kontakt', '/foo/_assets/a.js'])
    expect(out.data).toContain('/foo/kontakt')
  })

  it('reuses the cached assets on the next render and hands out a fresh array', async () => {
    const fetch = vi.fn(stub().fetch)
    const target = stub({ buildAssets: { dir: '/_nuxt/', paths: ['a.js'] }, fetch })
    const renderer = createRendererNuxt(config, () => target)
    const first = renderedOutput(await renderer.render(input))
    const second = renderedOutput(await renderer.render(input))
    expect(fetch.mock.calls.filter((call) => call[0] === '/_nuxt/a.js')).toHaveLength(1)
    expect(second.assets).not.toBe(first.assets)
    expect(second.assets).toEqual(first.assets)
  })

  it('runs one sync for overlapping renders', async () => {
    const fetch = vi.fn(stub().fetch)
    const target = stub({ buildAssets: { dir: '/_nuxt/', paths: ['a.js'] }, fetch })
    const renderer = createRendererNuxt(config, () => target)
    await Promise.all([renderer.render(input), renderer.render(input), renderer.render(input)])
    expect(fetch.mock.calls.filter((call) => call[0] === '/_nuxt/a.js')).toHaveLength(1)
  })

  it('retries a failed asset sync on the next render', async () => {
    const target = stub({ buildAssets: { dir: '/_nuxt/', paths: ['missing.js'] } })
    const renderer = createRendererNuxt(config, () => target)
    const failed = await renderer.render(input)
    expect(expectErr(failed, 'RENDER_FAILED').message).toMatch(/build asset/)
    target.buildAssets = { dir: '/_nuxt/', paths: ['a.js'] }
    expect(paths(renderedOutput(await renderer.render(input)))).toEqual(['_nuxt/a.js'])
  })

  it('rejects an empty manifest instead of publishing a page without assets', async () => {
    const target = stub({ buildAssets: { dir: '/_nuxt/', paths: [] } })
    const result = await createRendererNuxt(config, () => target).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/manifest is empty/)
  })

  it('ships no assets when the config disables them', async () => {
    const target = stub({ buildAssets: { dir: '/_nuxt/', paths: ['a.js'] } })
    const out = renderedOutput(await createRendererNuxt({ assets: false }, () => target).render(input))
    expect(out.assets).toBeUndefined()
  })

  it('ships no assets when the target has no build manifest', async () => {
    const out = renderedOutput(await createRendererNuxt(config, () => stub()).render(input))
    expect(out.assets).toBeUndefined()
  })

  it('marks the page as statically delivered once, on the <html> element, and keeps the rest byte for byte', async () => {
    const html = page('/kontakt')
    const out = renderedOutput(await createRendererNuxt(config, () => serving(html)).render(input))
    const data = String(out.data)
    expect(data.match(/data-kestrel-delivery="static"/g)).toHaveLength(1)
    expect(data).toMatch(/^<!DOCTYPE html><html data-kestrel-delivery="static" lang="de" data-kestrel-build="b1">/)
    expect(data.replace(' data-kestrel-delivery="static"', '')).toBe(html)
  })

  it('marks the first <html> tag only, whatever its case', async () => {
    const html =
      '<!doctype html><HTML><head></head><body><p>&lt;html&gt;</p><script type="application/json" data-ssr="true" id="__NUXT_DATA__">[{}]</script></body></HTML>'
    const out = renderedOutput(await createRendererNuxt(config, () => serving(html)).render(input))
    expect(String(out.data)).toBe(html.replace('<HTML>', '<HTML data-kestrel-delivery="static">'))
  })

  it('returns RENDER_FAILED when the markup has no <html> element', async () => {
    const result = await createRendererNuxt(config, () =>
      serving('<body><script type="application/json" id="__NUXT_DATA__">[{}]</script></body>'),
    ).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/no <html> element/)
  })

  it('returns RENDER_FAILED when the page embeds no payload', async () => {
    const result = await createRendererNuxt(config, () => serving(page('/kontakt', ''))).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/__NUXT_DATA__/)
  })

  it('returns RENDER_FAILED when the page was not rendered on the server', async () => {
    const html = page(
      '/kontakt',
      '<script type="application/json" data-nuxt-data="nuxt-app" data-ssr="false" id="__NUXT_DATA__">[{}]</script>',
    )
    const result = await createRendererNuxt(config, () => serving(html)).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/not rendered on the server/)
  })

  it('returns RENDER_FAILED when the payload lives in a separate file, as with an isr or cache route rule', async () => {
    const html = page(
      '/kontakt',
      '<script type="application/json" data-nuxt-data="nuxt-app" data-ssr="true" id="__NUXT_DATA__" data-src="/kontakt/_payload.json?abc">[{}]</script>',
    )
    const result = await createRendererNuxt(config, () => serving(html)).render(input)
    expect(expectErr(result, 'RENDER_FAILED').message).toMatch(/_payload\.json|separate file/)
  })

  it('fetches the page with the path and a reporter and every asset with the path alone, so no request data reaches the render', async () => {
    const fetch = vi.fn(stub().fetch)
    const target = stub({ fetch, buildAssets: { dir: '/_nuxt/', paths: ['a.js', 'logo.svg'] } })
    renderedOutput(await createRendererNuxt(config, () => target).render(input))
    expect(fetch).toHaveBeenCalledTimes(3)
    for (const call of fetch.mock.calls) {
      const [path, onProblem, ...rest] = call
      expect(typeof path).toBe('string')
      expect(typeof onProblem).toBe(path === '/kontakt' ? 'function' : 'undefined')
      expect(rest).toEqual([])
    }
  })
})

describe('renderer/nuxt with parts the render left out', () => {
  const input = { type: 'pages', id: 'p1', locale: 'de', path: '/kontakt', format: 'html', document: { id: 'p1' } }

  function reporting(
    problems: RenderProblem[],
    response = () =>
      new Response(page('/kontakt'), {
        headers: { 'content-type': 'text/html', [RENDER_PROBLEMS_HEADER]: String(problems.length) },
      }),
  ) {
    const fetch = vi.fn((path: string, onProblem?: (problem: RenderProblem) => void) => {
      if (path.startsWith('/_nuxt/')) return stub().fetch(path)
      problems.forEach((problem) => onProblem?.(problem))
      return Promise.resolve(response())
    })
    return { fetch, target: stub({ fetch }) }
  }

  it('refuses the page with what failed, where and why, and fetches no assets for it', async () => {
    const { fetch, target } = reporting([
      { kind: 'error', type: 'hero', id: 'b1', position: '1', code: 'TypeError' },
      { kind: 'unknown', type: 'banner', id: 'b2', position: '2.left.1' },
      { kind: 'request', type: 'media "m1"', code: 'HTTP 500' },
    ])
    const failure = expectErr(await createRendererNuxt(config, () => target).render(input), 'RENDER_FAILED')
    expect(failure.message).toContain(
      [
        '/kontakt: Block "hero" (position 1, id b1) failed to render: TypeError',
        'Block "banner" (position 2.left.1, id b2) has no component in app/blocks/',
        'Request for media "m1" failed: HTTP 500; the server log has the message',
      ].join('\n'),
    )
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('names the error of a page that failed outside its blocks instead of its status', async () => {
    const { target } = reporting(
      [{ kind: 'page', type: '', code: 'TypeError' }],
      () => new Response('error page', { status: 500 }),
    )
    const failure = expectErr(await createRendererNuxt(config, () => target).render(input), 'RENDER_FAILED')
    expect(failure.message).toContain(
      '/kontakt: Page failed to render outside its blocks: TypeError; the server log has the message',
    )
  })

  it('refuses a page that carries only the count, as a target without a reporter sends it', async () => {
    const fetch: NuxtTarget['fetch'] = (path) =>
      path.startsWith('/_nuxt/')
        ? stub().fetch(path)
        : Promise.resolve(
            new Response(page(path), { headers: { 'content-type': 'text/html', [RENDER_PROBLEMS_HEADER]: '2' } }),
          )
    const failure = expectErr(await createRendererNuxt(config, () => stub({ fetch })).render(input), 'RENDER_FAILED')
    expect(failure.message).toContain('/kontakt')
    expect(failure.message).toContain('2 part(s) of the page')
    expect(renderFailureOf(failure.message)).toEqual({ blocks: [], requests: [], others: 2 })
  })

  it('keeps a redirect and an answer of 410 withheld and an answer of 503 repeatable, whatever the render reported', async () => {
    const problems: RenderProblem[] = [{ kind: 'error', type: 'hero', position: '1' }]
    const answer = (response: () => Response) =>
      createRendererNuxt(config, () => reporting(problems, response).target).render(input)
    expect(
      expectOk(await answer(() => new Response(null, { status: 301, headers: { location: '/neu' } }))),
    ).toMatchObject({ kind: 'withheld', reason: 'redirected' })
    expect(expectOk(await answer(() => new Response('gone', { status: 410 })))).toMatchObject({
      kind: 'withheld',
      reason: 'gone',
    })
    expectErr(await answer(() => new Response('busy', { status: 503 })), 'TRANSIENT')
  })

  it('names the error of a page that failed with a repeatable status', async () => {
    const { target } = reporting(
      [{ kind: 'page', type: '', code: 'HTTP 503' }],
      () => new Response('error page', { status: 503 }),
    )
    const failure = expectErr(await createRendererNuxt(config, () => target).render(input), 'TRANSIENT')
    expect(failure.message).toContain(
      '/kontakt: Page failed to render outside its blocks: HTTP 503; the server log has the message',
    )
  })

  it('renders the next attempt when the cause is gone', async () => {
    const problems: RenderProblem[] = [{ kind: 'error', type: 'feed', position: '1', code: 'ECONNREFUSED' }]
    const response = () => new Response(page('/kontakt'), { headers: { 'content-type': 'text/html' } })
    const renderer = createRendererNuxt(config, () => reporting(problems, response).target)
    expectErr(await renderer.render(input), 'RENDER_FAILED')
    problems.length = 0
    renderedOutput(await renderer.render(input))
  })
})

describe('renderer/nuxt static-marker', () => {
  it('names the delivery and build attributes and the static value', () => {
    expect(DELIVERY_ATTRIBUTE).toBe('data-kestrel-delivery')
    expect(STATIC_DELIVERY).toBe('static')
    expect(BUILD_ATTRIBUTE).toBe('data-kestrel-build')
    expect(RENDER_PROBLEMS_HEADER).toBe('x-kestrel-render-problems')
  })
})
