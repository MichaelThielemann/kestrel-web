import { describe, it, expect, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { renderProblems } from '../utils/render-problems'
import { sanitizeOnServer, serverHtml } from './useSanitizedHtml'
import { sanitizerCases } from './__fixtures__/sanitizer-cases'

vi.mock('./useSite', () => ({ useSitePage: () => ({ value: null }) }))

describe('sanitizeOnServer', () => {
  it('removes script tags and their content', async () => {
    expect(await sanitizeOnServer('<p>hi</p><script>alert(1)</script>')).toBe('<p>hi</p>')
  })

  it('removes inline event handler attributes', async () => {
    expect(await sanitizeOnServer('<p onclick="alert(1)">hi</p>')).toBe('<p>hi</p>')
  })

  it('removes javascript: links', async () => {
    expect(await sanitizeOnServer('<a href="javascript:alert(1)">click</a>')).toBe('<a>click</a>')
  })

  it('removes iframes', async () => {
    expect(await sanitizeOnServer('<p>hi</p><iframe src="https://evil.example"></iframe>')).toBe('<p>hi</p>')
  })

  it('keeps allowed links, headings, lists, and bold/italic formatting', async () => {
    const html =
      '<h2>Title</h2><p>Some <strong>bold</strong> and <em>italic</em> text.</p><ul><li>one</li><li>two</li></ul><a href="https://example.com">link</a>'
    expect(await sanitizeOnServer(html)).toBe(html)
  })

  it.each(['__NUXT_DATA__', '__nuxt', 'teleports', 'Teleports', 'nuxt-loading', 'site-main', '_x', '1-intro', 'a b'])(
    'drops the id %j and keeps the element',
    async (id) => {
      expect(await sanitizeOnServer(`<div id="${id}">Text</div>`)).toBe('<div>Text</div>')
    },
  )

  it('keeps a letter-led anchor id', async () => {
    expect(await sanitizeOnServer('<h2 id="team-2026">Team</h2>')).toBe('<h2 id="team-2026">Team</h2>')
  })
})

describe('a text over the limits of the server', () => {
  const DEPTH_LIMIT = 512
  const FRAME_LIMIT = 1000
  const FORMATTING_LIMIT = 20_000
  const wrapping = (paragraphs: number): string =>
    `<p>${Array.from({ length: 500 }, (_, i) => `<b id="b${i}">`).join('')}</p>${'<p>x</p>'.repeat(paragraphs)}`
  const nested = (depth: number): string => `${'<b>'.repeat(depth)}deep${'</b>'.repeat(depth)}`
  const DEEP = nested(DEPTH_LIMIT + 1)
  const block = (props: Record<string, unknown>) => ({ place: { type: 'prose', id: 'b1', position: '2' }, props })

  it('is read up to the limit and refused above it, before the rest of it is read', async () => {
    expect(await sanitizeOnServer(nested(DEPTH_LIMIT))).toBe(nested(DEPTH_LIMIT))
    await expect(sanitizeOnServer(DEEP)).rejects.toMatchObject({ reason: 'markup-too-deep' })
    await expect(sanitizeOnServer('<iframe>x</iframe>'.repeat(FRAME_LIMIT))).rejects.toMatchObject({
      reason: 'frames-too-complex',
    })
    await expect(sanitizeOnServer(wrapping(FORMATTING_LIMIT / 500 + 1))).rejects.toMatchObject({
      reason: 'formatting-too-complex',
    })
    const before = process.cpuUsage()
    await expect(sanitizeOnServer('<b>'.repeat(1 << 18))).rejects.toMatchObject({ reason: 'markup-too-deep' })
    expect(process.cpuUsage(before).user / 1000).toBeLessThan(1000)
  })

  it('is left out of the page, and only it, with the field it stands in', async () => {
    const app = {}
    const log = vi.fn()
    const props = { body: '<p>short</p>', rows: [{ text: DEEP }] }
    expect(await serverHtml(app, '/about', '<p>short</p>', { block: block(props) }, log)).toBe('<p>short</p>')
    expect(log).not.toHaveBeenCalled()

    expect(await serverHtml(app, '/about', DEEP, { block: block(props) }, log)).toBe('')
    expect(log).toHaveBeenCalledTimes(1)
    expect(renderProblems(app)).toMatchObject([
      {
        kind: 'text',
        type: 'prose',
        id: 'b1',
        position: '2',
        field: '/rows/0/text',
        code: 'markup-too-deep',
        path: '/about',
      },
    ])
  })

  it('is found in the props of its block also when the block changed it before it was rendered', async () => {
    const app = {}
    expect(
      await serverHtml(
        app,
        '/about',
        `<p>Intro</p>${DEEP}`,
        { block: block({ kicker: '<b>x</b>', 'a/b~c': DEEP }) },
        vi.fn(),
      ),
    ).toBe('')
    expect(renderProblems(app)).toMatchObject([{ field: '/a~1b~0c' }])
  })

  it('names no field where the text comes from elsewhere', async () => {
    const app = {}
    await serverHtml(app, '/about', DEEP, { block: block({ kicker: '<b>x</b>' }) }, vi.fn())
    await serverHtml(app, '/about', DEEP, { document: { title: 'About', intro: DEEP, body: [] } }, vi.fn())
    await serverHtml(
      app,
      '/about',
      `<p>Imprint</p>${DEEP}`,
      { document: { title: 'About', body: [{ props: { body: DEEP } }] } },
      vi.fn(),
    )
    expect(renderProblems(app).map(({ type, field }) => [type, field])).toEqual([
      ['prose', undefined],
      ['', '/intro'],
      ['', undefined],
    ])
  })

  it('stays an error for a failure of another kind', async () => {
    await expect(
      serverHtml({}, '/about', boundaryCast<string>(Object.create(null), 'json'), {}, vi.fn()),
    ).rejects.toThrow()
  })
})

describe('sanitizeOnServer on the shared case list', () => {
  it.each(sanitizerCases)('$title', async ({ input, output }) => {
    const serverOutput = (await sanitizeOnServer(input)).replace(/ \/>/g, '>')
    expect(serverOutput).toBe(output)
  })
})

describe('the id rule next to the backend sanitizer', () => {
  it('drops every id the backend drops', async () => {
    const { createValidator } = await import('@michaelthielemann/kestrel-validate-jsonschema/impl')
    const { silentLogger } = await import('@michaelthielemann/kestrel/logger')
    const validator = await createValidator(
      { schemas: { 'x.html': { type: 'string', format: 'html' } }, maxDepth: 8, maxNodes: 100 },
      process.cwd(),
      silentLogger,
    )
    try {
      for (const id of [
        '__NUXT_DATA__',
        '__nuxt',
        '_x',
        '1-intro',
        'a b',
        'a:b',
        'ü',
        `a${'b'.repeat(64)}`,
        'team',
        'Team_2',
      ]) {
        const html = `<p id="${id}">x</p>`
        const backendKeeps = String(validator.sanitize('x.html', html)).includes('id=')
        const layerKeeps = (await sanitizeOnServer(html)).includes('id=')
        if (!backendKeeps) expect(layerKeeps, id).toBe(false)
      }
    } finally {
      validator.close()
    }
  })
})
