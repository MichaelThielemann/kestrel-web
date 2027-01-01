import { describe, expect, it, vi } from 'vitest'
import { cleanCachedHtml } from '../html-cleaning'
import { sanitizeInBrowser, sanitizeOnServer, type SanitizedHtmlCache } from './useSanitizedHtml'
import { sanitizerCases } from './__fixtures__/sanitizer-cases'

describe('sanitizeInBrowser', () => {
  it('removes script tags and their content', async () => {
    expect(await sanitizeInBrowser('<p>hi</p><script>alert(1)</script>')).toBe('<p>hi</p>')
  })

  it('removes inline event handler attributes', async () => {
    expect(await sanitizeInBrowser('<p onclick="alert(1)">hi</p>')).toBe('<p>hi</p>')
  })

  it('removes javascript: links', async () => {
    expect(await sanitizeInBrowser('<a href="javascript:alert(1)">click</a>')).toBe('<a>click</a>')
  })

  it('removes iframes', async () => {
    expect(await sanitizeInBrowser('<p>hi</p><iframe src="https://evil.example"></iframe>')).toBe('<p>hi</p>')
  })

  it('keeps allowed links, headings, lists, and bold/italic formatting', async () => {
    const html =
      '<h2>Title</h2><p>Some <strong>bold</strong> and <em>italic</em> text.</p><ul><li>one</li><li>two</li></ul><a href="https://example.com">link</a>'
    expect(await sanitizeInBrowser(html)).toBe(html)
  })

  it('throws when DOMPurify reports it is not supported in this environment', async () => {
    const { default: DOMPurify } = await import('dompurify')
    const wasSupported = DOMPurify.isSupported
    DOMPurify.isSupported = false
    try {
      await expect(sanitizeInBrowser('<p>hi</p>')).rejects.toThrow()
    } finally {
      DOMPurify.isSupported = wasSupported
    }
  })

  it('returns an empty string when DOMPurify yields no fragment', async () => {
    const { default: DOMPurify } = await import('dompurify')
    const original = DOMPurify.sanitize
    Object.defineProperty(DOMPurify, 'sanitize', { value: () => null, configurable: true, writable: true })
    try {
      expect(await sanitizeInBrowser('<p>hi</p>')).toBe('')
    } finally {
      Object.defineProperty(DOMPurify, 'sanitize', { value: original, configurable: true, writable: true })
    }
  })

  it.each(['__NUXT_DATA__', '__nuxt', 'teleports', 'nuxt-loading', 'site-main', '_x', '1-intro'])(
    'drops the id %j and keeps the element',
    async (id) => {
      expect(await sanitizeInBrowser(`<div id="${id}">Text</div>`)).toBe('<div>Text</div>')
    },
  )

  it('keeps a letter-led anchor id', async () => {
    expect(await sanitizeInBrowser('<h2 id="team-2026">Team</h2>')).toBe('<h2 id="team-2026">Team</h2>')
  })
})

describe('a text over the limits in the browser', () => {
  const nested = (depth: number): string => `${'<b>'.repeat(depth)}deep${'</b>'.repeat(depth)}`
  const wrapping = (around: number, paragraphs: number): string =>
    `<p>${Array.from({ length: around }, (_, i) => `<b id="b${i}">`).join('')}</p>${'<p>x</p>'.repeat(paragraphs)}`

  it.each([
    ['at the limit', nested(512)],
    ['above it', nested(513)],
    ['with many elements beside each other', '<p>One</p>'.repeat(2000)],
    ['with many paragraphs that are not closed', '<p>One'.repeat(2000)],
    ['with formatting in each of many paragraphs', '<p><b>One</b> <a href="/x">two</a></p>'.repeat(2000)],
    ['with formatting around many paragraphs', wrapping(500, 41)],
    ['with formatting around many paragraphs in few elements', wrapping(170, 130)],
  ])('is left out where the server leaves it out: %s', async (_case, html) => {
    const onServer = await sanitizeOnServer(html).catch(() => '')

    expect(await sanitizeInBrowser(html)).toBe(onServer)
  })

  it('is refused before the browser reads it', async () => {
    const { default: DOMPurify } = await import('dompurify')
    const read = vi.spyOn(DOMPurify, 'sanitize')
    try {
      expect(await sanitizeInBrowser('<b>'.repeat(1 << 18))).toBe('')
      expect(read).not.toHaveBeenCalled()
    } finally {
      read.mockRestore()
    }
  })
})

describe('sanitizeInBrowser on the shared case list', () => {
  it.each(sanitizerCases)('$title', async ({ input, output }) => {
    expect(await sanitizeInBrowser(input)).toBe(output)
  })
})

describe('cleanCachedHtml', () => {
  const cleaned = (value: unknown, source: 'payload' | 'static' = 'payload') => {
    const cache: SanitizedHtmlCache = { payload: { data: {} }, static: { data: {} } }
    cache[source].data.k = value
    cleanCachedHtml(cache, 'k')
    return cache[source].data.k
  }

  it.each(['payload', 'static'] as const)(
    'sanitizes what the %s data holds before the browser renders it',
    (source) => {
      expect(cleaned('<p>ok</p><img src="x" onerror="alert(1)">', source)).toBe('<p>ok</p><img src="x">')
    },
  )

  it('leaves a clean cached value unchanged, so hydration sees the server markup', () => {
    const clean = '<p>Line<br />two &amp; more</p>'
    expect(cleaned(clean)).toBe(clean)
  })

  it.each(sanitizerCases)('cleans a cached value the way the server does: $title', ({ input, output }) => {
    expect(cleaned(input)).toBe(output)
  })

  it.each(sanitizerCases)('leaves the server output of the case unchanged: $title', ({ output }) => {
    expect(cleaned(output)).toBe(output)
  })

  it('keeps a text the server left out empty while hydrating, so the browser does not read it either', () => {
    expect(cleaned('')).toBe('')
  })

  it('adds nothing for a key neither holds', () => {
    const cache: SanitizedHtmlCache = { payload: { data: {} }, static: { data: {} } }

    cleanCachedHtml(cache, 'k')

    expect(cache).toEqual({ payload: { data: {} }, static: { data: {} } })
    expect([Object.keys(cache.payload.data), Object.keys(cache.static.data)]).toEqual([[], []])
  })

  it('drops a cached value that is no text', () => {
    expect(cleaned({ html: '<p>ok</p>' })).toBeUndefined()
  })
})
