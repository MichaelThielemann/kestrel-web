import { describe, expect, it, vi } from 'vitest'
import { RENDER_PROBLEMS_HEADER } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import {
  blockPosition,
  forwardRenderProblems,
  renderProblems,
  renderProblemsHeaderValue,
  reportBlockError,
  reportHeadError,
  reportLargeList,
  reportRequestProblem,
  reportTextProblem,
  reportUnknownBlocks,
  requestFailure,
  setRenderProblemsHeader,
  watchHeadHooks,
} from './render-problems'

describe('render problems of a server render', () => {
  it('logs one line with the type, the place and the page path for a block that threw, with the error itself', () => {
    const app = {}
    const log = vi.fn()
    const error = new Error('props.items is undefined')
    reportBlockError(app, { type: 'hero', id: 'b1', position: '2.left.1' }, '/kontakt', error, log)

    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]?.[0]).toBe(
      'kestrel: block "hero" (position 2.left.1, id b1) on /kontakt failed to render, the page leaves the block out: props.items is undefined',
    )
    expect(log.mock.calls[0]?.[1]).toBe(error)
    expect(renderProblems(app)).toEqual([
      {
        kind: 'error',
        type: 'hero',
        id: 'b1',
        position: '2.left.1',
        path: '/kontakt',
        message: 'props.items is undefined',
        code: 'Error',
      },
    ])
  })

  it('says that a data source did not answer, for a block that failed on one', () => {
    const app = {}
    reportBlockError(
      app,
      { type: 'news', position: '1' },
      '/',
      Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
      vi.fn(),
    )
    expect(renderProblems(app)).toMatchObject([{ kind: 'error', type: 'news', cause: 'source' }])
  })

  it('logs one line with the type, the place and the page path for every node whose type has no component', () => {
    const app = {}
    const log = vi.fn()
    reportUnknownBlocks(
      app,
      [{ type: 'hero' }, { type: 'banner' }, { type: 'toString' }],
      { hero: {} },
      '/en/about',
      '3.right',
      log,
    )

    expect(log.mock.calls.map((call) => String(call[0]))).toEqual([
      'kestrel: block type "banner" (position 3.right.2) on /en/about has no component in app/blocks/, the page leaves the block out',
      'kestrel: block type "toString" (position 3.right.3) on /en/about has no component in app/blocks/, the page leaves the block out',
    ])
    expect(renderProblems(app).map((problem) => problem.kind)).toEqual(['unknown', 'unknown'])
  })

  it('logs nothing and records nothing when every type has a component', () => {
    const app = {}
    const log = vi.fn()
    reportUnknownBlocks(app, [{ type: 'hero' }], { hero: {} }, '/', undefined, log)

    expect(log).not.toHaveBeenCalled()
    expect(renderProblems(app)).toEqual([])
  })

  it('keeps the problems of two renders apart', () => {
    const first = {}
    const second = {}
    reportUnknownBlocks(first, [{ type: 'banner' }], {}, '/a', undefined, vi.fn())

    expect(renderProblems(first)).toHaveLength(1)
    expect(renderProblems(second)).toEqual([])
  })
})

describe('the problems of a render that somebody asked for', () => {
  it('reach the one who asked, each once and without the page path, and no other render', () => {
    const app = {}
    const report = vi.fn()
    forwardRenderProblems(app, report)
    reportBlockError(app, { type: 'hero', id: 'b1', position: '1' }, '/a', new Error('boom'), vi.fn())
    reportBlockError({}, { type: 'teaser', position: '1' }, '/b', new Error('other'), vi.fn())

    expect(report.mock.calls).toEqual([[{ kind: 'error', type: 'hero', id: 'b1', position: '1', code: 'Error' }]])
  })
})

describe('a text in HTML that the server does not read to its end', () => {
  const REFUSAL = {
    reason: 'markup-too-deep',
    message: 'has more than 512 elements inside each other',
    fix: 'paste the text without its formatting',
  }

  it('is logged with the page, the block, the field, the cause and the fix, and counts toward the header', () => {
    const app = {}
    const log = vi.fn()
    reportTextProblem(
      app,
      { block: { type: 'prose', id: 'b1', position: '2' }, field: '/body' },
      '/about',
      REFUSAL,
      log,
    )

    expect(log.mock.calls).toEqual([
      [
        'kestrel: the text at "/body" of block "prose" (position 2, id b1) on /about has more than 512 elements inside each other, so the page leaves it out (markup-too-deep; fix: paste the text without its formatting; `kestrel upgrade data` lists every stored text like it as data/deep-html)',
      ],
    ])
    expect(renderProblems(app)).toEqual([
      {
        kind: 'text',
        type: 'prose',
        id: 'b1',
        position: '2',
        field: '/body',
        code: 'markup-too-deep',
        path: '/about',
        message: String(log.mock.calls[0]?.[0]).split(' on /about ')[1],
      },
    ])
    expect(renderProblemsHeaderValue(renderProblems(app))).toBe('1')
  })

  it('is logged without a block for one outside the blocks, and without a field where none is known', () => {
    const app = {}
    const log = vi.fn()
    reportTextProblem(app, { field: '/intro' }, '/about', REFUSAL, log)
    reportTextProblem(app, { block: { type: 'team', position: '1' } }, '/about', REFUSAL, log)

    expect(log.mock.calls[0]?.[0]).toContain('kestrel: the text at "/intro" outside the blocks on /about has more than')
    expect(log.mock.calls[1]?.[0]).toContain('kestrel: a text of block "team" (position 1) on /about has more than')
    expect(renderProblems(app)).toMatchObject([
      { kind: 'text', type: '', field: '/intro' },
      { kind: 'text', type: 'team' },
    ])
  })
})

describe('the place of a block', () => {
  it('counts from one and follows the parent and the slot', () => {
    expect(blockPosition(2)).toBe('3')
    expect(blockPosition(0, '3.left')).toBe('3.left.1')
  })
})

describe('a request that failed during a server render', () => {
  it('logs one line with the subject and the page path, with the error itself, and counts toward the header', () => {
    const app = {}
    const log = vi.fn()
    const error = new Error('fetch failed')
    reportRequestProblem(app, 'media "m1"', '/kontakt', 'fetch failed', error, log)

    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]?.[0]).toBe(
      'kestrel: media "m1" on /kontakt could not be loaded, the page renders without it: fetch failed',
    )
    expect(log.mock.calls[0]?.[1]).toBe(error)
    expect(renderProblems(app)).toEqual([
      { kind: 'request', type: 'media "m1"', path: '/kontakt', message: 'fetch failed', code: 'Error' },
    ])
    expect(renderProblemsHeaderValue(renderProblems(app))).toBe('1')
  })
})

describe('what a failed read says about itself', () => {
  it('is the message of the answer, or its status when it has none', () => {
    expect(requestFailure({ status: 500, data: { error: 'storage is full', code: 'INTERNAL' } })).toBe(
      'storage is full',
    )
    expect(
      requestFailure({
        status: 500,
        response: { status: 500, headers: new Headers() },
        data: { statusCode: 500, statusMessage: 'Server Error', error: true },
      }),
    ).toBe('answered 500')
    expect(requestFailure(new Error('fetch failed'))).toBe('fetch failed')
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

describe('a hook of the head that fails', () => {
  it('is reported and logged with its error, counts toward the header, and leaves no unhandled rejection', async () => {
    const app = {}
    const report = vi.fn()
    const log = vi.fn()
    const error = new TypeError('feed is undefined')
    const hooks = {
      callHook: vi.fn((_name: string, _context: unknown): Promise<void> | undefined => Promise.reject(error)),
    }
    const { callHook } = hooks
    forwardRenderProblems(app, report)
    watchHeadHooks(hooks, (name, thrown) => reportHeadError(app, name, '/kontakt', thrown, log))
    await expect(hooks.callHook('tags:resolve', { tags: [] })).rejects.toBe(error)

    expect(callHook).toHaveBeenCalledExactlyOnceWith('tags:resolve', { tags: [] })
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'kestrel: the hook "tags:resolve" of the head on /kontakt failed: feed is undefined',
      error,
    )
    expect(report).toHaveBeenCalledExactlyOnceWith({ kind: 'page', part: 'head', type: '', code: 'TypeError' })
    expect(renderProblemsHeaderValue(renderProblems(app))).toBe('1')
  })

  it('passes on what a hook that works answers', () => {
    const failed = vi.fn()
    const hooks = { callHook: (_name: string, _context: unknown): Promise<void> | undefined => undefined }
    watchHeadHooks(hooks, failed)
    expect(hooks.callHook('ssr:render', {})).toBeUndefined()
    expect(failed).not.toHaveBeenCalled()
  })
})

describe('a list that puts many entries into the page', () => {
  it('is warned about once per render, above 100 entries only, and is no missing part of the page', () => {
    const app = {}
    const log = vi.fn()
    reportLargeList(app, 'team', 100, '/team', log)
    expect(log).not.toHaveBeenCalled()
    reportLargeList(app, 'team', 240, '/team', log)
    reportLargeList(app, 'team', 240, '/team', log)
    expect(log.mock.calls).toEqual([
      [
        'kestrel: the HTML of /team carries all 240 entries of "team", which makes the page slow to load, because useCollectionData("team") has no limit there (fix: set a limit, such as limit: 20, and offer the rest with showMore())',
      ],
    ])
    reportLargeList({}, 'team', 240, '/team', log)
    expect(log).toHaveBeenCalledTimes(2)
    expect(renderProblems(app)).toEqual([])
  })
})

describe('the render problems header', () => {
  it('carries the number of problems and nothing else, also for a type name outside Latin-1', () => {
    const app = {}
    reportUnknownBlocks(app, [{ type: 'bänner-✓' }, { type: 'teaser' }], {}, '/', undefined, vi.fn())
    reportBlockError(app, { type: 'hero', position: '3' }, '/', 'boom', vi.fn())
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
