import { createDocument, getHTMLFromFragment, getSchema } from '@tiptap/vue-3'
import { HTML_ALLOWED_ATTRIBUTES, HTML_ALLOWED_TAGS } from '@michaelthielemann/kestrel-contracts/helpers/html-allowlist'
import { describe, expect, it } from 'vitest'
import { resolveRichtextConfig } from '../richtext-options'
import { buildRichtextExtensions } from '../richtext-extensions'
import { detectRichtextLoss } from '../richtext-loss'
import { EDITOR_ATTRIBUTES, EDITOR_ELEMENTS } from './editor-support'
import { editableHtml } from './stored-html'

const schema = getSchema(buildRichtextExtensions(resolveRichtextConfig(undefined)))

const AROUND: Record<string, (own: string) => string> = {
  li: (own) => `<ul>${own}</ul>`,
  dt: (own) => `<dl>${own}</dl>`,
  dd: (own) => `<dl>${own}</dl>`,
  figcaption: (own) => `<figure>${own}</figure>`,
  caption: (own) => `<table>${own}</table>`,
  thead: (own) => `<table>${own}</table>`,
  tbody: (own) => `<table>${own}</table>`,
  tfoot: (own) => `<table>${own}</table>`,
  tr: (own) => `<table><tbody>${own}</tbody></table>`,
  th: (own) => `<table><tbody><tr>${own}</tr></tbody></table>`,
  td: (own) => `<table><tbody><tr>${own}</tr></tbody></table>`,
}
const INSIDE: Record<string, string> = {
  ul: '<li>Word</li>',
  ol: '<li>Word</li>',
  table: '<tbody><tr><td>Word</td></tr></tbody>',
  thead: '<tr><th>Word</th></tr>',
  tbody: '<tr><td>Word</td></tr>',
  tfoot: '<tr><td>Word</td></tr>',
  tr: '<td>Word</td>',
  dl: '<dt>Word</dt>',
}
const EMPTY = new Set(['br', 'hr', 'img'])
const KEEPS_CLASS = new Set('p h1 h2 h3 h4 h5 h6 blockquote pre ul ol li a span'.split(' '))
const VALUES: Record<string, string> = {
  href: 'https://example.test/',
  src: 'https://example.test/a.png',
  target: '_blank',
  rel: 'nofollow',
  lang: 'en',
  dir: 'rtl',
  width: '30',
  height: '20',
  loading: 'lazy',
  colspan: '2',
  rowspan: '2',
  scope: 'col',
  start: '3',
  type: 'a',
}
const SAME: Record<string, string> = { b: 'strong', i: 'em' }

function stored(tag: string, attribute?: string): string {
  const given = [
    ...(tag === 'a' && attribute !== 'href' ? ['href'] : []),
    ...(attribute === undefined ? (tag === 'span' ? ['class'] : []) : [attribute]),
  ]
  const open = `<${tag}${given.map((name) => ` ${name}="${VALUES[name] ?? 'mark'}"`).join('')}>`
  const own = EMPTY.has(tag) ? open : `${open}${INSIDE[tag] ?? 'Word'}</${tag}>`
  return `<p>Before</p>${(AROUND[tag] ?? ((html: string) => html))(own)}<p>After</p>`
}

function opened(html: string): HTMLElement {
  const body = new DOMParser().parseFromString(
    getHTMLFromFragment(createDocument(editableHtml(html), schema).content, schema),
    'text/html',
  ).body
  expect(body.textContent).toContain('Before')
  return body
}

const kept = (tag: string, attribute?: string): boolean => {
  const name = SAME[tag] ?? tag
  return opened(stored(tag, attribute)).querySelector(attribute === undefined ? name : `${name}[${attribute}]`) !== null
}

describe('the list of what the editor keeps', () => {
  it.each(HTML_ALLOWED_TAGS.map((tag) => [tag]))('says what becomes of <%s>, which the server stores', (tag) => {
    const support = EDITOR_ELEMENTS[tag]
    expect(support, `<${tag}> is stored by the server; add it to EDITOR_ELEMENTS`).toBeDefined()
    expect(kept(tag)).toBe(support === 'kept')
    const loss = detectRichtextLoss(schema, stored(tag))
    if (support === 'kept' || support === 'wrapper') expect(loss).toBeNull()
    else expect(loss).not.toBeNull()
  })

  it.each(Object.entries(HTML_ALLOWED_ATTRIBUTES).flatMap(([tag, names]) => names.map((name) => [tag, name] as const)))(
    'says what becomes of the attribute %s[%s], which the server stores',
    (tag, name) => {
      const support = EDITOR_ATTRIBUTES[tag]?.[name]
      expect(support, `${tag}[${name}] is stored by the server; add it to EDITOR_ATTRIBUTES`).toBeDefined()
      if (tag === '*') return
      expect(kept(tag, name)).toBe(support === 'kept')
      if (support === 'kept') expect(detectRichtextLoss(schema, stored(tag, name))).toBeNull()
    },
  )

  const everywhere = HTML_ALLOWED_TAGS.filter(
    (tag) => EDITOR_ELEMENTS[tag] === 'kept' || EDITOR_ELEMENTS[tag] === 'wrapper',
  )
  it.each(everywhere.flatMap((tag) => (HTML_ALLOWED_ATTRIBUTES['*'] ?? []).map((name) => [tag, name] as const)))(
    'knows whether <%s> keeps its %s',
    (tag, name) => {
      const stays = name === 'class' && KEEPS_CLASS.has(tag)
      expect(kept(tag, name)).toBe(stays)
      const { formats = [], anchors = 0 } = detectRichtextLoss(schema, stored(tag, name)) ?? {}
      expect([formats, anchors]).toEqual(
        name === 'id' ? [[], 1] : [stays ? [] : [`richtext.loss.format.${EDITOR_ATTRIBUTES['*']?.[name]}`], 0],
      )
    },
  )
})
