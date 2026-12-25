import { getSchema } from '@tiptap/vue-3'
import { describe, expect, it } from 'vitest'
import type { RichtextFieldDefOptions } from '#kestrel-core/app/types/kestrel'
import { buildRichtextExtensions } from '../richtext-extensions'
import { resolveRichtextConfig } from '../richtext-options'
import { lossOfFiles, lostAnything, readPastedHtml, type PasteLoss } from './pasted-html'

const NONE: PasteLoss = { pictures: 0, embeds: 0, files: 0, tables: 0, formats: [] }
const schemaOf = (options?: RichtextFieldDefOptions) => getSchema(buildRichtextExtensions(resolveRichtextConfig(options)))
const everything = schemaOf()
const read = (html: string, options?: RichtextFieldDefOptions) => readPastedHtml(html, options ? schemaOf(options) : everything)
const PICTURE = '<img src="https://example.test/a.png">'

describe('a pasted table', () => {
  const tables: [string, string, string, number][] = [
    ['one paragraph per row, the cells apart', '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>', '<p>a | b</p><p>c | d</p>', 1],
    ['rows without their table', '<meta charset="utf-8"><tr><td>a</td><td>b</td></tr>', '<p>a | b</p>', 1],
    ['cells without their row', '<!--StartFragment--><td>a</td><td>b</td>', '<p>a | b</p>', 1],
    ['an empty cell keeps its place before the last filled one', '<table><tr><td></td><td>b</td><td></td><td>d</td><td> </td></tr></table>', '<p> | b | | d</p>', 1],
    ['an empty row', '<table><tr><td>a</td><td>b</td></tr><tr><td></td><td></td></tr></table>', '<p>a | b</p><p></p>', 1],
    ['blocks, line breaks and formats inside a cell', '<table><tr><td><p>a</p><p>b<br>c</p></td><td><ul><li><b>d</b></li><li>e</li></ul></td></tr></table>', '<p> a b c | <b>d</b> e </p>', 1],
    ['a row of one cell beside rows of several', '<table><tr><td colspan="2"><h2>Top</h2></td></tr><tr><td>a</td><td>b</td></tr></table>', '<div><h2>Top</h2></div><p>a | b</p>', 1],
    ['caption, head and foot in reading order', '<table><caption>Open</caption><tfoot><tr><td>y</td><td>z</td></tr></tfoot><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>c</td><td>d</td></tr></tbody></table>', '<div>Open</div><p>a | b</p><p>c | d</p><p>y | z</p>', 1],
    ['a table that only arranges its content', '<table><tr><td></td><td><h2>a</h2><p>b</p></td></tr></table>', '<div></div><div><h2>a</h2><p>b</p></div>', 0],
    ['a table inside such a table', '<table><tr><td><table><tr><td>a</td><td>b</td></tr></table></td></tr></table>', '<div><p>a | b</p></div>', 1],
  ]
  it.each(tables)('becomes %s', (_name, html, expected, count) => {
    const { html: result, loss } = read(html)
    expect(result.replace(/<!--.*?-->|<meta[^>]*>/g, '').replace(/ +/g, ' ')).toBe(expected)
    expect(loss).toEqual({ ...NONE, tables: count })
  })

  it('is plain HTML afterwards, also when it comes from another editor', () => {
    expect(read('<table data-pm-slice="1 1 -2 []"><tr><td><p>a</p></td><td><p>b</p></td></tr></table>').html).not.toContain('data-pm-slice')
    expect(read('<p data-pm-slice="1 1 []">a  b</p>').html).toBe('<p data-pm-slice="1 1 []">a  b</p>')
  })
})

describe('what a paste cannot bring', () => {
  it('counts pictures and embedded content and takes them out with the blocks that held nothing else', () => {
    const { html, loss } = read(`<p>a</p><p>${PICTURE}</p><figure><svg><text>x</text></svg><figcaption>b</figcaption></figure><video>c<source></video><object><embed></object>`)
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
    const html = '<h1>a</h1><h2>b</h2><ol><li>c</li></ol><blockquote>d</blockquote><hr><p><b>e</b> <a href="https://example.test/">f</a></p>'
    expect(read(html, { headings: [2], formats: [] }).loss.formats).toEqual(['richtext.heading1', 'richtext.orderedList', 'richtext.blockquote', 'richtext.horizontalRule', 'richtext.link'])
  })

  it('names a link whose address the field cannot keep', () => {
    expect(read('<p><a href="file:///c:/a.txt">a</a></p>').loss.formats).toEqual(['richtext.link'])
    expect(read('<p><a href="file:///c:/a.txt"></a>a</p>').loss.formats).toEqual([])
  })

  it('counts files that come alone', () => {
    expect(lossOfFiles([new File([], 'a.png', { type: 'image/png' }), new File([], 'b.pdf', { type: 'application/pdf' })])).toEqual({ ...NONE, pictures: 1, files: 1 })
  })
})

it('keeps the words of terms and headings of a list apart, and an empty first line of code', () => {
  expect(read('<dl><dt>a</dt><dt>b</dt></dl><main>c</main>d').html).toBe('<dl><div>a</div><div>b</div></dl><div>c</div>d')
  expect(read('<pre>\n\na</pre>').html).toBe('<pre>\n\na</pre>')
})
