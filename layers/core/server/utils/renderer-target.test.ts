import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { RenderProblem } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { renderReporterOf, type RenderedDocument } from '../../app/utils/render-report'
import { rendererTarget, type BlockPositions } from './renderer-target'

const app = { baseURL: '/', buildAssetsDir: '/_nuxt/', cdnURL: '' }

describe('rendererTarget', () => {
  it("renders through Nitro's localFetch with the path only, so no request data reaches a publish", async () => {
    const response = new Response('<html></html>')
    const localFetch = vi.fn((_path: string) => Promise.resolve(response))
    const target = rendererTarget({ localFetch }, app, ['a.js'], false)

    await expect(target.fetch('/about')).resolves.toBe(response)
    expect(localFetch).toHaveBeenCalledTimes(1)
    expect(localFetch.mock.calls[0]).toEqual(['/about'])
  })

  const heroBoom: RenderProblem = { kind: 'error', type: 'hero', id: 'b1', position: '1', code: 'TypeError' }
  const renderingWith = (problem: RenderProblem, document?: RenderedDocument) =>
    vi.fn((_path: string, init?: { context: Record<string, unknown> }) => {
      renderReporterOf({ __unenv__: init?.context })?.(problem, document)
      return Promise.resolve(new Response(''))
    })

  it("adds nothing but the reporter to a page's request, where only the process itself can read it", async () => {
    const localFetch = renderingWith(heroBoom)
    const report = vi.fn()
    await rendererTarget({ localFetch }, app, [], false).fetch('/about', report)

    expect(localFetch).toHaveBeenCalledTimes(1)
    const init = localFetch.mock.calls[0]?.[1]
    expect(Object.keys(init ?? {})).toEqual(['context'])
    expect(Object.keys(init?.context ?? {})).toHaveLength(1)
    expect(report.mock.calls).toEqual([[heroBoom]])
  })

  it('gives a failed block its place in the stored document, and the place of the render when that is not known', async () => {
    const document = { collection: 'pages', id: 'p1', locale: 'de' }
    const positions = vi
      .fn<BlockPositions>()
      .mockResolvedValueOnce(new Map([['b1', '2']]))
      .mockResolvedValueOnce(new Map())
      .mockRejectedValueOnce(new Error('closed'))
    const report = vi.fn<(problem: RenderProblem) => void>()
    const target = rendererTarget({ localFetch: renderingWith(heroBoom, document) }, app, [], false, positions)
    for (let render = 0; render < 3; render += 1) await target.fetch('/about', report)

    expect(positions.mock.calls[0]).toEqual([document, ['b1']])
    expect(report.mock.calls.map(([problem]) => problem.position)).toEqual(['2', '1', '1'])
  })

  it("reads the reporter a project's own target hands over as `onProblem`, as the renderer's README shows it", () => {
    const readme = readFileSync(new URL('../../../../packages/renderer-nuxt/README.md', import.meta.url), 'utf8')
    expect(readme).toContain('fetch: (path, onProblem) => nitro.localFetch(path, { context: { onProblem } })')
    const onProblem = vi.fn()
    renderReporterOf({ __unenv__: { onProblem } })?.({ kind: 'page', type: '', code: 'TypeError' })
    expect(onProblem).toHaveBeenCalledWith({ kind: 'page', type: '', code: 'TypeError' })
  })

  it("finds no reporter on a visitor's request, whatever its headers say", () => {
    expect(renderReporterOf({ headers: { onProblem: '1' } })).toBeUndefined()
    expect(renderReporterOf({ __unenv__: { onProblem: '1' } })).toBeUndefined()
  })

  it('names the build assets under the build assets directory, unless a CDN serves them', () => {
    const localFetch = () => Promise.resolve(new Response(''))
    expect(rendererTarget({ localFetch }, app, ['a.js'], false)).toMatchObject({
      dev: false,
      baseURL: '/',
      buildAssets: { dir: '/_nuxt/', paths: ['a.js'] },
    })
    expect(
      rendererTarget({ localFetch }, { ...app, cdnURL: 'https://cdn.example' }, ['a.js'], true),
    ).not.toHaveProperty('buildAssets')
  })
})
