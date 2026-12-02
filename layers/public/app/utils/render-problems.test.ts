import { describe, expect, it, vi } from 'vitest'
import { RENDER_PROBLEMS_HEADER } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { renderProblems, renderProblemsHeaderValue, reportBlockError, reportRequestProblem, reportUnknownBlocks, setRenderProblemsHeader } from './render-problems'

describe('render problems of a server render', () => {
  it('logs one line with the type and the page path for a block that threw, with the error itself', () => {
    const app = {}
    const log = vi.fn()
    const error = new Error('props.items is undefined')
    reportBlockError(app, 'hero', '/kontakt', error, log)

    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]?.[0]).toBe('kestrel: block "hero" on /kontakt failed to render, the page leaves the block out: props.items is undefined')
    expect(log.mock.calls[0]?.[1]).toBe(error)
    expect(renderProblems(app)).toEqual([{ kind: 'error', type: 'hero', path: '/kontakt', message: 'props.items is undefined' }])
  })

  it('logs one line with the type and the page path for every node whose type has no component', () => {
    const app = {}
    const log = vi.fn()
    reportUnknownBlocks(app, [{ type: 'hero' }, { type: 'banner' }, { type: 'toString' }], { hero: {} }, '/en/about', log)

    expect(log.mock.calls.map((call) => String(call[0]))).toEqual([
      'kestrel: block type "banner" on /en/about has no component in app/blocks/, the page leaves the block out',
      'kestrel: block type "toString" on /en/about has no component in app/blocks/, the page leaves the block out',
    ])
    expect(renderProblems(app).map((problem) => problem.kind)).toEqual(['unknown', 'unknown'])
  })

  it('logs nothing and records nothing when every type has a component', () => {
    const app = {}
    const log = vi.fn()
    reportUnknownBlocks(app, [{ type: 'hero' }], { hero: {} }, '/', log)

    expect(log).not.toHaveBeenCalled()
    expect(renderProblems(app)).toEqual([])
  })

  it('keeps the problems of two renders apart', () => {
    const first = {}
    const second = {}
    reportUnknownBlocks(first, [{ type: 'banner' }], {}, '/a', vi.fn())

    expect(renderProblems(first)).toHaveLength(1)
    expect(renderProblems(second)).toEqual([])
  })
})

describe('a request that failed during a server render', () => {
  it('logs one line with the subject and the page path, with the error itself, and counts toward the header', () => {
    const app = {}
    const log = vi.fn()
    const error = new Error('fetch failed')
    reportRequestProblem(app, 'media "m1"', '/kontakt', 'fetch failed', error, log)

    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]?.[0]).toBe('kestrel: media "m1" on /kontakt could not be loaded, the page renders without it: fetch failed')
    expect(log.mock.calls[0]?.[1]).toBe(error)
    expect(renderProblems(app)).toEqual([{ kind: 'request', type: 'media "m1"', path: '/kontakt', message: 'fetch failed' }])
    expect(renderProblemsHeaderValue(renderProblems(app))).toBe('1')
  })
})

describe('the same failed request asked for twice in one render', () => {
  it('is logged and counted once', () => {
    const app = {}
    const log = vi.fn()
    reportRequestProblem(app, 'site settings "de"', '/', 'down', undefined, log)
    reportRequestProblem(app, 'site settings "de"', '/', 'down', undefined, log)
    reportRequestProblem(app, 'site settings "en"', '/', 'down', undefined, log)

    expect(log).toHaveBeenCalledTimes(2)
    expect(renderProblems(app)).toHaveLength(2)
  })
})

describe('the render problems header', () => {
  it('carries the number of problems and nothing else, also for a type name outside Latin-1', () => {
    const app = {}
    reportUnknownBlocks(app, [{ type: 'bänner-✓' }, { type: 'teaser' }], {}, '/', vi.fn())
    reportBlockError(app, 'hero', '/', 'boom', vi.fn())
    const headers = new Headers()
    setRenderProblemsHeader(renderProblems(app), (name, value) => headers.set(name, value))

    expect(headers.get(RENDER_PROBLEMS_HEADER)).toBe('3')
    expect(RENDER_PROBLEMS_HEADER).toBe('x-kestrel-render-problems')
  })

  it('is not set when the render recorded no problem', () => {
    const setHeader = vi.fn()
    setRenderProblemsHeader([], setHeader)

    expect(setHeader).not.toHaveBeenCalled()
    expect(renderProblemsHeaderValue([])).toBeUndefined()
  })
})
