import { createServer, IncomingMessage, ServerResponse, type Server } from 'node:http'
import { Socket } from 'node:net'
import { createApp, createError, createEvent, eventHandler, toNodeListener } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reducedErrors } from '../../app/utils/public-error'
import { isPageRender, markComponentRender, markPageRender, type RenderReporter } from '../../app/utils/render-report'
import { endsAnswer, markPageRenders, reportPageFailure, type PageRenderHooks } from './page-failure'

describe('a page render that ends in an error', () => {
  let server: Server | undefined
  const log = vi.fn()

  afterEach(() => {
    server?.close()
    log.mockClear()
  })

  async function respond(
    error: Error,
    onProblem?: RenderReporter,
    ofPage = true,
    components: boolean[] = [],
  ): Promise<Response> {
    const app = createApp({ onError: (failure, event) => reportPageFailure(failure, event, log) })
    app.use(
      eventHandler((event) => {
        if (ofPage) markPageRender(event.context)
        for (const running of components) markComponentRender(event.context, running)
        throw error
      }),
    )
    const listener = toNodeListener(app)
    server = createServer((request, response) => {
      if (onProblem !== undefined) Reflect.set(request, '__unenv__', { onProblem })
      void listener(request, response)
    })
    await new Promise<void>((done) => server?.listen(0, '127.0.0.1', done))
    const address = server.address()
    return fetch(
      `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/team?token=abc`,
    )
  }

  const answer = async (...args: Parameters<typeof respond>): Promise<number> => (await respond(...args)).status

  it.each<[string, Error, string, string, 'source'?]>([
    ['an error the page did not expect', new TypeError('nav is undefined'), 'TypeError', 'nav is undefined'],
    [
      'an error thrown as 503',
      createError({ statusCode: 503, message: 'the feed is closed' }),
      'HTTP 503',
      'the feed is closed',
      'source',
    ],
    ['an error with a status and no word', createError({ statusCode: 503 }), 'HTTP 503', 'answered 503', 'source'],
  ])(
    'names the code of %s to the target that asked for the page, and the message in the server log alone',
    async (_name, error, code, message, cause) => {
      const report = vi.fn()
      expect(await answer(error, report)).toBeGreaterThanOrEqual(500)
      expect(report.mock.calls).toEqual([[{ kind: 'page', type: '', code, ...(cause === undefined ? {} : { cause }) }]])
      expect(log.mock.calls).toEqual([[`kestrel: /team failed to render outside its blocks: ${message}`, error]])
    },
  )

  it('names the layout only for an error thrown while the components render', async () => {
    for (const [components, part] of [
      [[true], { part: 'layout' }],
      [[true, false], {}],
      [[], {}],
    ] as const) {
      const report = vi.fn()
      await respond(new TypeError('nav is undefined'), report, true, [...components])
      server?.close()
      expect(report.mock.calls).toEqual([[{ kind: 'page', type: '', ...part, code: 'TypeError' }]])
    }
  })

  it("says nothing about a page that is not there, and leaves an unexpected error of a visitor's page to the server's own log", async () => {
    const report = vi.fn()
    expect(await answer(createError({ statusCode: 404, message: 'Page not found' }), report)).toBe(404)
    server?.close()
    await answer(new Error('boom'))
    expect(report).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
  })

  it('logs the whole error behind a reduced one a page throws on', async () => {
    const origin = createError({ statusCode: 503, message: 'http://10.0.0.7/feed?key=abc' })
    const errors = reducedErrors<Record<string, Error | undefined>>({}, createError, vi.fn())
    errors.feed = origin
    expect(await (await respond(errors.feed ?? new Error('none'))).text()).not.toContain('10.0.0.7')
    expect(log.mock.calls).toEqual([
      ['kestrel: /team failed to render outside its blocks: http://10.0.0.7/feed?key=abc', origin],
    ])
  })

  it('answers a visitor with the status and its standard text, and keeps the message in the log', async () => {
    const error = () =>
      createError({
        statusCode: 503,
        statusMessage: 'Feed node 4 down',
        message: 'http://10.0.0.7/feed?key=abc',
        data: { host: '10.0.0.7', requestId: 'r-1' },
      })
    const response = await respond(error())
    expect(response.statusText).toBe('Service Unavailable')
    const body = await response.text()
    expect(body).not.toMatch(/10\.0\.0\.7|node 4/)
    expect(body).toContain('r-1')
    expect(log.mock.calls[0]?.[0]).toBe(
      'kestrel: /team failed to render outside its blocks: http://10.0.0.7/feed?key=abc',
    )
    server?.close()
    expect(await (await respond(error(), undefined, false)).text()).toContain('10.0.0.7')
  })
})

describe('the mark of a page render', () => {
  it('is set before the first hook of the render runs, and for no other hook', () => {
    const before: Parameters<PageRenderHooks['beforeEach']>[0][] = []
    markPageRenders({ beforeEach: (run) => before.push(run) })
    const event = () => {
      const request = new IncomingMessage(new Socket())
      return createEvent(request, new ServerResponse(request))
    }
    const [page, api] = [event(), event()]
    for (const run of before) {
      run({ name: 'render:before', args: ['render:before', { event: page }] })
      run({ name: 'request', args: ['request', api] })
      run({ name: 'render:before', args: [] })
    }
    expect(isPageRender(page.context)).toBe(true)
    expect(isPageRender(api.context)).toBe(false)
  })
})

describe('an error Nitro captured', () => {
  it('ended the answer unless Nuxt reports it for a read the page renders without', () => {
    expect(endsAnswer()).toBe(true)
    expect(endsAnswer(['request'])).toBe(true)
    expect(endsAnswer(['ssr', 'async-data'])).toBe(false)
  })
})
