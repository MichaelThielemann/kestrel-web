import { describe, expect, it } from 'vitest'
import { stripBrokenPageLinks } from './richtext-broken-links'

describe('stripBrokenPageLinks', () => {
  it.each([
    [
      'a link to a page that is not published',
      '<p>See <a href="#" data-kestrel-broken="pages:p1">the <b>plan</b></a> first.</p>',
      '<p>See the <b>plan</b> first.</p>',
    ],
    [
      'several, with attributes on both sides of the marker',
      '<a class="x" data-kestrel-broken="pages:p1" title="y">one</a>, <a href="/b">two</a>, <a data-kestrel-broken="">three</a>',
      'one, <a href="/b">two</a>, three',
    ],
    ['one that is not closed', '<a data-kestrel-broken="pages:p1">open', '<a data-kestrel-broken="pages:p1">open'],
    ['one that is cut off', 'x <a data-kestrel-broken="pages:p1"', 'x <a data-kestrel-broken="pages:p1"'],
    [
      'another element with the marker',
      '<abbr data-kestrel-broken="x">y</abbr>',
      '<abbr data-kestrel-broken="x">y</abbr>',
    ],
    ['no link', '<p>Text</p>', '<p>Text</p>'],
  ])('replaces a link by its text only where it is marked and closed: %s', (_case, html, stripped) => {
    expect(stripBrokenPageLinks(html)).toBe(stripped)
  })

  it.each(['<a data-kestrel-broken=""', '<a data-kestrel-broken="">', '<a ', ' data-kestrel-broken="'])(
    'reads 1 MiB of %s in the time its length takes',
    (piece) => {
      const html = `<a${piece.repeat((1 << 20) / piece.length)}`
      const before = process.cpuUsage()

      expect(stripBrokenPageLinks(html)).toBe(html)

      expect(process.cpuUsage(before).user / 1000).toBeLessThan(1000)
    },
  )
})
