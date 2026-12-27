import { getSchema } from '@tiptap/vue-3'
import type { Schema } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import { detectRichtextLoss, writtenHtml } from '../richtext-loss'
import { buildRichtextExtensions } from '../richtext-extensions'
import { resolveRichtextConfig } from '../richtext-options'
import { bodyOf } from './gone-content'

const schemaOf = (options?: Record<string, unknown>): Schema =>
  getSchema(buildRichtextExtensions(resolveRichtextConfig(options)))
const every = schemaOf()
const formatsOf = (html: string, schema = every): string[] => detectRichtextLoss(schema, html)?.formats ?? []

describe('detectRichtextLoss, place by place', () => {
  it.each([
    ['a heading in a list, which leaves it', '<ul><li>a</li><li><h3>b</h3></li></ul>', ['richtext.bulletList']],
    ['a quote in a list', '<ol><li><blockquote>a</blockquote></li></ol>', ['richtext.orderedList']],
    [
      'formats inside a code block',
      '<pre><strong>a</strong> <a href="/b">b</a></pre>',
      ['richtext.bold', 'richtext.link'],
    ],
    [
      'a heading in a table cell',
      '<table><tbody><tr><td><h3>a</h3></td><td>b</td></tr></tbody></table>',
      ['richtext.heading3'],
    ],
    [
      'a class inside another',
      '<p><span class="one"><span class="two">a</span></span></p>',
      ['richtext.loss.format.look'],
    ],
    ['a class without words', '<p>a <strong class="icon"></strong></p>', ['richtext.loss.format.look']],
    [
      'a rule in a table',
      '<table><tbody><tr><td>a<hr></td><td>b</td></tr></tbody></table>',
      ['richtext.horizontalRule'],
    ],
  ])('names %s', (_name, html, formats) => {
    expect(formatsOf(html)).toEqual(formats)
  })

  it.each([
    ['a heading', '<h2></h2><p>a</p>', ['richtext.heading2']],
    ['a heading with a line break', '<p>a</p><h3><br></h3>', ['richtext.heading3']],
    ['a quote', '<blockquote><p></p></blockquote>', ['richtext.blockquote']],
    ['a list item', '<ul><li></li></ul>', ['richtext.bulletList']],
    ['a code block', '<pre></pre>', ['richtext.codeBlock']],
  ])(
    'names %s without words where the field does not offer it, and keeps it silently where it does',
    (_name, html, formats) => {
      expect(formatsOf(html, schemaOf({ formats: [], headings: [] }))).toEqual(formats)
      expect(detectRichtextLoss(every, html)).toBeNull()
    },
  )

  it.each([
    ['code in a link', '<p><a href="/a"><code>a</code></a></p>'],
    ['code in bold and italic', '<p><strong><code>a</code></strong> <em>b <code>c</code></em></p>'],
    ['a link around blocks', '<a href="/a"><h3>a</h3><p>b</p></a>'],
    ['the same format twice', '<p><em><i>a</i></em></p>'],
    [
      'nested quotes and lists',
      '<blockquote><blockquote><ul><li>a<ol><li>b</li></ol></li></ul></blockquote></blockquote>',
    ],
  ])('says nothing of %s, which stays', (_name, html) => {
    expect(detectRichtextLoss(every, html)).toBeNull()
  })

  it('counts each place, so what survives elsewhere hides nothing', () => {
    expect(formatsOf('<pre><a href="/a">a</a></pre><p><a href="/a">b</a></p>')).toEqual(['richtext.link'])
    expect(formatsOf('<p><small>a</small> <small>b</small></p>')).toHaveLength(2)
  })
})

const LANGS = ['en', 'fr']
const INLINE = ['strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'mark', 'code', 'small', 'span', 'a']
const BLOCKS = [
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'ul',
  'ol',
  'dl',
  'figure',
  'table',
]

function randomHtml(seed: number): string {
  let state = seed
  let words = 0
  const next = (n: number): number => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
    return ((mixed ^ (mixed >>> 14)) >>> 0) % n
  }
  const pick = (list: readonly string[]): string => list[next(list.length)] ?? ''
  const several = (most: number, one: () => string): string => Array.from({ length: 1 + next(most) }, one).join('')
  const attributes = (): string =>
    [
      next(9) === 0 ? ` class="c${next(3)}"` : '',
      next(20) === 0 ? ` id="i${next(99)}"` : '',
      next(20) === 0 ? ` lang="${pick(LANGS)}"` : '',
      next(25) === 0 ? ' dir="rtl"' : '',
    ].join('')
  const wrap = (tag: string, content: string): string =>
    `<${tag}${tag === 'a' ? ` href="/${next(3)}"` : ''}${attributes()}>${content}</${tag}>`
  const inline = (depth: number): string => {
    const kind = next(12)
    if (kind === 0) return '<br>'
    if (kind === 1) return `<img src="/a.png" alt="${pick(['', 'Quay', 'Gate'])}">`
    if (kind === 2) return `<span class="c${next(3)}"></span>`
    if (kind < 7 || depth === 0) return `${pick(['', ' '])}w${words++}`
    return wrap(
      pick(INLINE),
      several(2, () => inline(depth - 1)),
    )
  }
  const block = (depth: number): string => {
    const tag = pick(BLOCKS)
    const flow = (): string =>
      depth === 0 || next(2) === 0 ? several(3, () => inline(2)) : several(2, () => block(depth - 1))
    if (next(12) === 0) return `<hr${attributes()}>`
    if (tag === 'ul' || tag === 'ol')
      return wrap(
        tag,
        several(3, () => wrap('li', flow())),
      )
    if (tag === 'dl')
      return wrap(
        'dl',
        several(
          2,
          () =>
            wrap(
              'dt',
              several(2, () => inline(1)),
            ) + wrap('dd', flow()),
        ),
      )
    if (tag === 'figure')
      return wrap(
        'figure',
        flow() +
          (next(2)
            ? wrap(
                'figcaption',
                several(2, () => inline(1)),
              )
            : ''),
      )
    if (tag === 'table') {
      const rows = (cell: string): string =>
        several(2, () =>
          wrap(
            'tr',
            several(3, () => wrap(cell, next(4) ? flow() : '')),
          ),
        )
      return wrap(
        'table',
        (next(3) ? '' : wrap('caption', inline(1))) +
          (next(2) ? wrap('thead', rows('th')) : '') +
          (next(3) ? '' : wrap('tfoot', rows('td'))) +
          wrap('tbody', rows('td')),
      )
    }
    if (tag === 'blockquote' || tag === 'div') return wrap(tag, flow())
    return wrap(
      tag,
      several(3, () => inline(2)),
    )
  }
  return several(3, () => block(2))
}

const NAMES: Record<string, string> = {
  strong: 'richtext.bold',
  b: 'richtext.bold',
  em: 'richtext.italic',
  i: 'richtext.italic',
  u: 'richtext.underline',
  s: 'richtext.strikethrough',
  sub: 'richtext.subscript',
  sup: 'richtext.superscript',
  mark: 'richtext.highlight',
  code: 'richtext.inlineCode',
  pre: 'richtext.codeBlock',
  ul: 'richtext.bulletList',
  ol: 'richtext.orderedList',
  blockquote: 'richtext.blockquote',
  small: 'richtext.loss.format.small',
  dl: 'richtext.loss.format.definitionList',
  figcaption: 'richtext.loss.format.caption',
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((level) => [`h${level}`, `richtext.heading${level}`])),
}
const TABLE_PARTS = 'table, thead, tbody, tfoot, tr, th, td, caption'

function shownBy(element: Element): [value: string, name: string][] {
  const tag = element.localName
  const same = tag === 'b' ? 'strong' : tag === 'i' ? 'em' : tag
  const shown: [string, string][] = []
  const depth = (selector: string): number => {
    let n = 0
    for (let at: Element | null = element; at; at = at.parentElement) if (at.matches(selector)) n++
    return n
  }
  const name = NAMES[tag]
  if (tag === 'ul' || tag === 'ol') shown.push([`${tag}${depth('ul, ol')}`, name ?? ''])
  else if (tag === 'blockquote') shown.push([`${tag}${depth('blockquote')}`, name ?? ''])
  else if (name && !(tag === 'code' && element.closest('pre'))) shown.push([same, name])
  if (element.hasAttribute('href')) shown.push([`href ${element.getAttribute('href')}`, 'richtext.link'])
  if (element.className && !element.matches(TABLE_PARTS))
    shown.push([`${same}.${element.className}`, 'richtext.loss.format.look'])
  if (element.hasAttribute('lang'))
    shown.push([`${same} lang ${element.getAttribute('lang')}`, 'richtext.loss.format.language'])
  if (element.hasAttribute('dir'))
    shown.push([`${same} dir ${element.getAttribute('dir')}`, 'richtext.loss.format.direction'])
  return shown
}

function wordsShown(body: HTMLElement): Map<string, Map<string, string>> {
  const found = new Map<string, Map<string, string>>()
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const shown = new Map<string, string>()
    for (let at = walker.currentNode.parentElement; at && at !== body; at = at.parentElement)
      for (const [value, name] of shownBy(at)) shown.set(value, name)
    for (const [word] of (walker.currentNode.textContent ?? '').matchAll(/w\d+/g)) found.set(word, shown)
  }
  return found
}

function expectedLoss(
  html: string,
  written: string,
): { formats: string[]; pictures: number; tables: number; anchors: number } {
  const [before, after] = [bodyOf(html), bodyOf(written)]
  const kept = wordsShown(after)
  const names = new Set<string>()
  for (const [word, shown] of wordsShown(before)) {
    expect(kept.has(word), `${word} is missing in ${written}`).toBe(true)
    for (const [value, name] of shown) if (!kept.get(word)?.has(value)) names.add(name)
  }
  const count = (body: HTMLElement, selector: string): number => body.querySelectorAll(selector).length
  if (count(before, 'hr') > count(after, 'hr')) names.add('richtext.horizontalRule')
  const wordless = (body: HTMLElement): Map<string, [number, string]> => {
    const found = new Map<string, [number, string]>()
    for (const element of body.querySelectorAll(
      '[class], [lang], [dir], a, h1, h2, h3, h4, h5, h6, blockquote, pre, ul, ol',
    )) {
      if (/\S/.test(element.textContent ?? '') || element.querySelector('img')) continue
      for (const [value, name] of shownBy(element))
        if (/[. ]/.test(value) || element.matches('h1, h2, h3, h4, h5, h6, blockquote, pre, ul, ol'))
          found.set(value, [(found.get(value)?.[0] ?? 0) + 1, name])
    }
    return found
  }
  const left = wordless(after)
  for (const [value, [n, name]] of wordless(before)) if (n > (left.get(value)?.[0] ?? 0)) names.add(name)
  return {
    formats: [...names].sort(),
    pictures: count(before, 'img'),
    tables: count(before, 'table'),
    anchors: count(before, '[id]'),
  }
}

describe('random stored HTML, opened and written by the editor', () => {
  const some = schemaOf({ formats: ['bold', 'link', 'bulletList'], headings: [2, 3] })
  const none = schemaOf({ formats: [], headings: [] })

  it.each([
    ['every format', every],
    ['some formats', some],
    ['no format', none],
  ])('keeps every word and names every difference and nothing else in a field with %s', (_name, schema) => {
    for (let seed = 1; seed <= 80; seed++) {
      const html = randomHtml(seed * 7919)
      const { formats, pictures, tables, anchors } = expectedLoss(html, writtenHtml(schema, html))
      const loss = detectRichtextLoss(schema, html)
      const found = {
        formats: [...new Set(loss?.formats)].sort(),
        pictures: loss?.pictures.length ?? 0,
        tables: loss?.tables ?? 0,
        anchors: loss?.anchors ?? 0,
      }
      expect(found, `${html}\n${writtenHtml(schema, html)}`).toEqual({ formats, pictures, tables, anchors })
    }
  })
})

describe('the numbering of a list, which the server and the editor do not keep', () => {
  it.each([
    [
      'an item with a number of its own',
      '<ol><li value="7"><p>a</p></li><li><p>b</p></li></ol>',
      ['richtext.loss.format.itemNumber'],
    ],
    [
      'each item that jumps',
      '<ol start="3"><li><p>a</p></li><li value="9"><p>b</p></li><li value="2"><p>c</p></li></ol>',
      ['richtext.loss.format.itemNumber', 'richtext.loss.format.itemNumber'],
    ],
    [
      'a list that counts backwards',
      '<ol reversed><li><p>a</p></li><li><p>b</p></li></ol>',
      ['richtext.loss.format.reversed'],
    ],
  ])('names %s', (_name, html, formats) => {
    expect(formatsOf(html)).toEqual(formats)
  })

  it.each([
    [
      'numbers that are the ones counted anyway',
      '<ol start="3"><li value="3"><p>a</p></li><li value="4"><p>b</p></li></ol>',
    ],
    ['a number on a bullet', '<ul><li value="7"><p>a</p></li></ul>'],
    ['a value that is no number', '<ol><li value="x"><p>a</p></li></ol>'],
  ])('says nothing of %s', (_name, html) => {
    expect(detectRichtextLoss(every, html)).toBeNull()
  })
})
