import { getSchema } from '@tiptap/vue-3'
import { describe, expect, it } from 'vitest'
import type { RichtextFieldDefOptions } from '#kestrel-core/app/types/kestrel'
import { buildRichtextExtensions } from '../richtext-extensions'
import { resolveRichtextConfig } from '../richtext-options'
import { lossOfFiles, lostAnything, readPastedHtml, type PasteLoss } from './pasted-html'

const NONE: PasteLoss = { pictures: 0, embeds: 0, files: 0, rules: 0, tables: 0, links: 0, formats: [], numbering: [] }
const schemaOf = (options?: RichtextFieldDefOptions) =>
  getSchema(buildRichtextExtensions(resolveRichtextConfig(options)))
const everything = schemaOf()
const read = (html: string, options?: RichtextFieldDefOptions) =>
  readPastedHtml(html, options ? schemaOf(options) : everything)
const PICTURE = '<img src="https://example.test/a.png">'

describe('a pasted table', () => {
  const tables: [string, string, string, number][] = [
    [
      'one paragraph per row, the cells apart',
      '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>',
      '<p>a | b</p><p>c | d</p>',
      1,
    ],
    ['rows without their table', '<meta charset="utf-8"><tr><td>a</td><td>b</td></tr>', '<p>a | b</p>', 1],
    ['cells without their row', '<!--StartFragment--><td>a</td><td>b</td>', '<p>a | b</p>', 1],
    [
      'an empty cell keeps its place before the last filled one',
      '<table><tr><td></td><td>b</td><td></td><td>d</td><td> </td></tr></table>',
      '<p> | b | | d</p>',
      1,
    ],
    [
      'an empty row',
      '<table><tr><td>a</td><td>b</td></tr><tr><td></td><td></td></tr></table>',
      '<p>a | b</p><p></p>',
      1,
    ],
    [
      'blocks, line breaks and formats inside a cell',
      '<table><tr><td><p>a</p><p>b<br>c</p></td><td><ul><li><b>d</b></li><li>e</li></ul></td></tr></table>',
      '<p> a b c | <b>d</b> e </p>',
      1,
    ],
    [
      'a row of one cell beside rows of several',
      '<table><tr><td colspan="2"><h2>Top</h2></td></tr><tr><td>a</td><td>b</td></tr></table>',
      '<div><h2>Top</h2></div><p>a | b</p>',
      1,
    ],
    [
      'caption, head and foot in reading order',
      '<table><caption>Open</caption><tfoot><tr><td>y</td><td>z</td></tr></tfoot><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>c</td><td>d</td></tr></tbody></table>',
      '<div>Open</div><p>a | b</p><p>c | d</p><p>y | z</p>',
      1,
    ],
    [
      'a table that only arranges its content',
      '<table><tr><td></td><td><h2>a</h2><p>b</p></td></tr></table>',
      '<div></div><div><h2>a</h2><p>b</p></div>',
      0,
    ],
    [
      'a table inside such a table',
      '<table><tr><td><table><tr><td>a</td><td>b</td></tr></table></td></tr></table>',
      '<div><p>a | b</p></div>',
      1,
    ],
  ]
  it.each(tables)('becomes %s', (_name, html, expected, count) => {
    const { html: result, loss } = read(html)
    expect(result.replace(/<!--.*?-->|<meta[^>]*>/g, '').replace(/ +/g, ' ')).toBe(expected)
    expect(loss).toEqual({ ...NONE, tables: count })
  })

  it('drops the hidden row that ends the table of an office program, and keeps an empty one', () => {
    expect(
      read(
        '<table><tr><td>a</td><td>b</td></tr><tr height="0" style="display: none"><td width="64"></td><td width="64"></td></tr></table>',
      ).html,
    ).toBe('<p>a | b</p>')
    expect(read('<table><tr><td>a</td><td>b</td></tr><tr height="0"><td></td><td></td></tr></table>').html).toBe(
      '<p>a | b</p>',
    )
    expect(
      read('<table><tr><td>a</td><td>b</td></tr><tr style="display: none"><td>c</td><td>d</td></tr></table>').html,
    ).toContain('c | d')
  })

  it('hands the look of the cell and of all that holds it on to the words, the nearest one inside', () => {
    expect(
      read(
        '<table style="font-weight: 700"><tbody style="font-style: italic"><tr style="text-decoration: underline"><td style="font-weight: 400"><p style="font-style: normal">a</p></td><td>b</td></tr></tbody></table>',
      ).html.replace(/ +/g, ' '),
    ).toBe(
      '<p><span style="font-weight: 700"><span style="font-style: italic"><span style="text-decoration: underline"><span style="font-weight: 400"> <span style="font-style: normal">a</span> </span> | b</span></span></span></p>',
    )
    expect(
      read('<table><tr style="font-weight: 700"><td style="font-style: italic"><h2>a</h2></td></tr></table>').html,
    ).toBe('<div><div style="font-weight: 700"><div style="font-style: italic"><h2>a</h2></div></div></div>')
    expect(read('<dl><dt style="font-weight: 700">a</dt></dl>').html).toBe(
      '<dl><div><div style="font-weight: 700">a</div></div></dl>',
    )
  })

  it('is found behind any number of comments', () => {
    const comments = '<!-- a -->'.repeat(1000)
    expect(read(`${comments}<td>a</td><td>b</td>`).html).toContain('<p>a | b</p>')
    expect(read(`${comments}<p>a</p>`).html).toContain('<p>a</p>')
    expect(read(`${'<!--'.repeat(1000)}<td>a</td>`).html).toBe('')
  })

  it('is plain HTML afterwards, also when it comes from another editor', () => {
    expect(
      read('<table data-pm-slice="1 1 -2 []"><tr><td><p>a</p></td><td><p>b</p></td></tr></table>').html,
    ).not.toContain('data-pm-slice')
    expect(read('<p data-pm-slice="1 1 []">a  b</p>').html).toBe('<p data-pm-slice="1 1 []">a  b</p>')
  })
})

describe('the style rules that come with pasted HTML', () => {
  it('give the words their look, a later rule over an earlier one and the own style over both', () => {
    const { html } = read(
      '<html><head><style><!-- p { font-weight: 400; color: red } .a { font-weight: 700 } @page { margin: 0 } --></style></head><body><style>.b { font-style: italic }</style><p class="a">a</p><p class="a b" style="font-weight: 400">b</p><p>c</p></body></html>',
    )
    expect(html).not.toContain('<style')
    const body = new DOMParser().parseFromString(html, 'text/html').body
    expect(
      [...body.querySelectorAll('p')].map(({ style }) => [style.fontWeight, style.fontStyle, style.color]),
    ).toEqual([
      ['700', '', ''],
      ['400', 'italic', ''],
      ['400', '', ''],
    ])
  })

  it('leave out a rule whose selector names a namespace and keep the ones around it', () => {
    const { html, loss } = read(
      `<html><head><style>@namespace o "urn:schemas-microsoft-com:office:office"; .a { font-weight: 700 } o|p { font-style: italic } .b { font-style: italic }</style></head><body><p class="a">a</p><p class="b">b${PICTURE}</p></body></html>`,
    )
    expect(html).toContain('font-weight: 700')
    expect(html).toContain('font-style: italic')
    expect(loss).toEqual({ ...NONE, pictures: 1 })
  })

  it('leave the alignment out, that of a rule, a block, a cell and what holds them', () => {
    const { html, loss } = read(
      '<style>p.a { text-align: justify; font-weight: 700 }</style><p class="a">a</p><div style="text-align: center"><h2 style="color: red; text-align: right">b</h2></div><table style="text-align: center"><tr><td style="text-align: right">c</td><td>d</td></tr></table>',
    )
    expect(html).not.toContain('text-align')
    expect(html).toContain('<p class="a" style="font-weight: 700;">a</p><div><h2 style="color: red;">b</h2></div>')
    expect(loss).toEqual({ ...NONE, tables: 1 })
  })

  it('hide a picture nobody could see', () => {
    expect(read(`<style>img { display: none }</style>${PICTURE}`).loss).toEqual(NONE)
  })
})

describe('what a paste cannot bring', () => {
  it('takes out many pictures of one block', () => {
    const { html, loss } = read(
      `<p>a${`<b>${PICTURE}</b>`.repeat(3000)}</p><div>${`<p>${PICTURE}</p>`.repeat(3000)}</div>`,
    )
    expect(html.replace(/ +/g, '')).toBe('<p>a</p>')
    expect(loss).toEqual({ ...NONE, pictures: 6000 })
  })

  it('counts pictures and embedded content and takes them out with the blocks that held nothing else', () => {
    const { html, loss } = read(
      `<p>a</p><p>${PICTURE}</p><figure><svg><text>x</text></svg><figcaption>b</figcaption></figure><video>c<source></video><object><embed></object>`,
    )
    expect(html.replace(/ /g, '')).toBe('<p>a</p><figure><figcaption>b</figcaption></figure>')
    expect(loss).toEqual({ ...NONE, pictures: 2, embeds: 2 })
  })

  it('keeps the words around a picture apart', () => {
    expect(read(`<p>a${PICTURE}b</p>`).html).toBe('<p>a b</p>')
    expect(read(`<p>a<b>${PICTURE}</b>b</p>`).html).toBe('<p>a b</p>')
  })

  it.each([
    '<img width="1" height="1" src="https://example.test/a.gif">',
    '<img style="display: none" src="https://example.test/a.png">',
    '<a href="https://example.test/">a<svg aria-hidden="true"></svg></a>',
    '<!-- a --><style>p {}</style><p id="a" style="color: red; font-size: 40px"><font face="serif">b</font></p><script>1</script>',
    '<p style="text-align: center">a <a href="javascript:void(0)">b</a></p>',
    '<h1>a</h1><ul><li>b</li></ul><blockquote>c</blockquote><hr><pre>d</pre>',
  ])('says nothing about %s', (html) => {
    expect(lostAnything(read(html).loss)).toBe(false)
  })

  it('names structure the field does not offer, but no missing look', () => {
    const html =
      '<h1>a</h1><h2>b</h2><ol><li>c</li></ol><blockquote>d</blockquote><hr><hr><p><b>e</b> <a href="https://example.test/">f</a></p>'
    expect(read(html, { headings: [2], formats: [] }).loss).toEqual({
      ...NONE,
      rules: 2,
      formats: ['richtext.heading1', 'richtext.orderedList', 'richtext.blockquote', 'richtext.link'],
    })
  })

  it('names a link whose address the field cannot keep', () => {
    expect(read('<p><a href="file:///c:/a.txt">a</a> <a href="ftp://example.test/">b</a></p>').loss).toEqual({
      ...NONE,
      links: 2,
    })
    expect(read('<p><a href="file:///c:/a.txt"></a>a</p>').loss).toEqual(NONE)
    expect(read('<p><a href="file:///c:/a.txt">a</a></p>', { formats: [] }).loss).toEqual({
      ...NONE,
      formats: ['richtext.link'],
    })
  })

  it('counts files that come alone', () => {
    expect(
      lossOfFiles([new File([], 'a.png', { type: 'image/png' }), new File([], 'b.pdf', { type: 'application/pdf' })]),
    ).toEqual({ ...NONE, pictures: 1, files: 1 })
  })
})

it('keeps the words of terms and headings of a list apart, and an empty first line of code', () => {
  expect(read('<dl><dt>a</dt><dt>b</dt></dl><main>c</main>d').html).toBe(
    '<dl><div>a</div><div>b</div></dl><div>c</div>d',
  )
  expect(read('<pre>\n\na</pre>').html).toBe('<pre>\n\na</pre>')
})

describe('a pasted numbered list', () => {
  it('says which numbering it does not take over', () => {
    expect(read('<ol reversed><li value="7">a</li></ol>').loss).toEqual({
      ...NONE,
      numbering: ['richtext.loss.format.reversed', 'richtext.loss.format.itemNumber'],
    })
    expect(lostAnything(read('<ol reversed><li>a</li></ol>').loss)).toBe(true)
    expect(read('<ol start="3" type="a"><li value="3">a</li></ol>').loss).toEqual(NONE)
  })
})
