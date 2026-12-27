import { beforeAll, describe, expect, it } from 'vitest'
import { htmlStorage } from '#kestrel-core/__fixtures__/stored-html'
import { cleaningKeepsWords, cleaningLoss, type CleanedPart } from './cleaned-content'
import { NO_LOSS } from './gone-content'
import type { RichtextLoss } from '../richtext-loss'

let stored: (html: string) => string

beforeAll(async () => {
  stored = await htmlStorage()
})

describe('cleaningLoss', () => {
  it.each<[string, Partial<RichtextLoss>]>([
    ['<p>a</p><script>x()</script>', { cleaned: [{ kind: 'script' }] }],
    ['<script>x()</script><p>a</p>', { cleaned: [{ kind: 'script' }] }],
    ['<p onclick="x()" onfocus="x()">a</p>', { cleaned: [{ kind: 'script' }, { kind: 'script' }] }],
    [
      '<iframe src="https://video.example/7"></iframe>',
      { cleaned: [{ kind: 'embed', address: 'https://video.example/7' }] },
    ],
    [
      '<video controls><source src="/film.mp4"><track src="/film.vtt"></video>',
      { cleaned: [{ kind: 'embed', address: '/film.mp4' }] },
    ],
    ['<object data="/plan.pdf"><p>Plan</p></object>', { cleaned: [{ kind: 'embed', address: '/plan.pdf' }] }],
    ['<svg viewBox="0 0 1 1"><path d="M0 0"></path></svg>', { cleaned: [{ kind: 'embed' }] }],
    [
      '<section data-note="a"><p data-note="b">a</p></section>',
      {
        cleaned: [
          { kind: 'other', name: 'section' },
          { kind: 'other', name: 'data-note' },
        ],
      },
    ],
    ['<p style="color: red">a</p>', { formats: ['richtext.loss.format.look'] }],
    ['<style>p { color: red }</style><p>a</p>', { formats: ['richtext.loss.format.look'] }],
    ['<p><a href="javascript:x()">a</a></p>', { links: [{ text: 'a', address: 'javascript:x()' }] }],
    ['<p><a href="\u00a0ftp://a.example">a</a></p>', { links: [{ text: 'a', address: '\u00a0ftp://a.example' }] }],
    ['<p><a href="java\u0001script:x()">a</a></p>', { links: [{ text: 'a', address: 'java\u0001script:x()' }] }],
    ['<h2 id="__top">a</h2>', { anchors: 1 }],
    ['<p style="text-align: center">a</p>', { alignment: true }],
    ['<p style="text-align: left">a</p>', { alignment: true }],
    ['<p style="text-align: right; color: red">a</p>', { alignment: true, formats: ['richtext.loss.format.look'] }],
    ['<p>a\uE000</p><a href="/x>b</a>', { cleaned: [{ kind: 'cut' }] }],
    ['<img src="blob:1" alt="Quay">', { pictures: [{ alt: 'Quay' }] }],
    ['<p>a</p><a href="/x>b</a><p>c</p>', { cleaned: [{ kind: 'cut' }] }],
    ['<ol start="3"><li value="7">a</li><li>b</li></ol>', { formats: ['richtext.loss.format.itemNumber'] }],
    ['<ol reversed=""><li>a</li><li>b</li></ol>', { formats: ['richtext.loss.format.reversed'] }],
  ])('names what the server takes out of %s', (html, loss) => {
    expect(cleaningLoss(html)).toEqual({ ...NO_LOSS, ...loss })
    expect(stored(html)).not.toBe(html)
  })

  it.each([
    'Plain & simple',
    '<p>a</p>',
    '<h2 id="team" class="wide" lang="de" dir="ltr">Team</h2>',
    '<p id="">a</p>',
    '<ol start="3" type="a"><li>a</li></ol>',
    '<p><a href="kestrel://pages/1" target="_blank">a</a></p>',
    '<table><tbody><tr><td colspan="2">a</td></tr></tbody></table>',
    '<ol start="3"><li value="3">a</li></ol>',
    '<ul><li value="7">a</li></ul>',
    '<img src="data:image/png;base64,AA" alt="">',
    '<p>a\uE000</p>',
    '1 < 2',
  ])('names nothing in %s', (html) => {
    expect(cleaningLoss(html)).toBeNull()
  })

  it('knows whether the words stay', () => {
    const keeps = (html: string) => cleaningKeepsWords(html, cleaningLoss(html) ?? NO_LOSS)
    expect(['<p onclick="x()">a</p>', '<section>a</section>', '<p>a</p><script>x()</script>'].map(keeps)).toEqual([
      true,
      true,
      true,
    ])
    expect(
      ['<textarea>a</textarea>', '<xmp>a</xmp>', '<iframe src="/a"></iframe>', '<p>a</p><a href="/x>b</a>'].map(keeps),
    ).toEqual([false, false, false, false])
  })
})

const ELEMENTS = [
  'p',
  'h2',
  'ul',
  'li',
  'a',
  'span',
  'div',
  'strong',
  'figure',
  'section',
  'article',
  'font',
  'form',
  'button',
  'nav',
]
const ATTRIBUTES = [
  'id="team"',
  'id="1a"',
  'class="wide"',
  'lang="de"',
  'style="color: red"',
  'onclick="x()"',
  'data-note="a"',
  'title="a"',
  'href="/a"',
  'href="javascript:x()"',
  'target="_blank"',
  'aria-label="a"',
  'start="x"',
]
const WHOLE = [
  '<script>x()</script>',
  '<iframe src="/a"></iframe>',
  '<img src="/a.png" alt="a">',
  '<img src="blob:1">',
  '<br>',
  'words',
  'more words',
]

function randomHtml(seed: number): string {
  let state = seed
  const next = (n: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff
    return (state >>> 8) % n
  }
  const pick = (list: readonly string[]): string => list[next(list.length)] ?? ''
  const part = (depth: number): string => {
    if (depth === 0 || next(3) === 0) return pick(WHOLE)
    const tag = pick(ELEMENTS)
    const attributes = [
      ...new Map(
        Array.from({ length: next(3) }, () => pick(ATTRIBUTES)).map((attribute) => [
          attribute.split('=')[0],
          attribute,
        ]),
      ).values(),
    ]
    return `<${[tag, ...attributes].join(' ')}>${Array.from({ length: 1 + next(3) }, () => part(depth - 1)).join('')}</${tag}>`
  }
  return Array.from({ length: 1 + next(3) }, () => part(3)).join('')
}

const elementsIn = (html: string): string[] => html.match(/<[a-z][^>]*>/g) ?? []
const attributesIn = (element: string): string[] =>
  (element.match(/ [a-z-]+=/g) ?? []).filter((name) => name !== ' rel=')
const heldBy = (html: string): number =>
  elementsIn(html).reduce((sum, element) => sum + 1 + attributesIn(element).length, 0)
const NOT_STORED = /^<(?:section|article|font|form|button|nav|iframe)\b/

const count = (loss: RichtextLoss | null): number =>
  loss === null
    ? 0
    : loss.pictures.length +
      loss.anchors +
      loss.formats.length +
      loss.links.length +
      loss.cleaned.filter((part: CleanedPart) => part.kind !== 'cut').length

describe('random stored HTML', () => {
  it('has as many elements and attributes named as the server takes out', () => {
    let lost = 0
    for (let seed = 1; seed <= 400; seed++) {
      const html = randomHtml(seed * 7919)
      const nested = new DOMParser().parseFromString(`<body>${html}`, 'text/html').body.innerHTML
      const taken = heldBy(nested) - heldBy(stored(nested))
      const withElement = elementsIn(nested)
        .filter((element) => NOT_STORED.test(element))
        .flatMap(attributesIn).length
      expect(count(cleaningLoss(nested)), nested).toBe(taken - withElement)
      lost += taken
    }
    expect(lost).toBeGreaterThan(500)
  })
})
