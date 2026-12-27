import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { createSSRApp, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { BlockNode } from '#kestrel-core/app/types/api'
import BlockRenderer from './BlockRenderer.vue'

vi.mock('../utils/block-guard', async () => {
  const { defineComponent } = await import('vue')
  return {
    default: defineComponent(
      (_, { slots }) =>
        () =>
          slots.default?.(),
    ),
    isLeftOut: () => false,
  }
})

vi.mock('#kestrel/blocks', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    blockComponents: {
      card: defineComponent({
        mixins: [{ props: { lead: { type: String } } }],
        extends: { props: ['kicker'] },
        props: {
          heading: { type: String },
          bodyText: { type: String },
          'aside-note': { type: String },
          media: { type: Object },
        },
        setup: (props: Record<string, unknown>) => () =>
          h(
            'section',
            { class: 'card' },
            [props.kicker, props.lead, props.heading, props.bodyText, props.asideNote, props.media ? 'media' : ''].map(
              (value) => h('p', String(value ?? '')),
            ),
          ),
      }),
      bare: defineComponent({ setup: () => () => h('section', { class: 'bare' }, 'bare') }),
    },
  }
})

const undeclared = `{
  "onclick": "window.__ran = true",
  "onMouseover": "window.__ran = true",
  ".innerHTML": "<img src=x>",
  "^data-forced": "yes",
  "innerHTML": "<img src=y>",
  "body-text": "<script></script>",
  "Heading": "other case",
  "asideNote": "camelized",
  "subtitle": "of a removed field",
  "hidden": true,
  "id": "taken",
  "class": "taken",
  "style": "display: none",
  "title": "taken",
  "data-type": "taken",
  "constructor": "taken",
  "__proto__": "taken",
  "toString": "taken"
}`
const declared = {
  kicker: 'from extends',
  lead: 'from a mixin',
  heading: 'a heading',
  bodyText: 'the text',
  'aside-note': 'a note',
  media: { id: 'm' },
}
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
function stored(): Record<string, unknown> {
  const parsed: unknown = JSON.parse(undeclared.replace(/\}\s*$/, `,${JSON.stringify(declared).slice(1)}`))
  if (!isRecord(parsed)) throw new Error('the stored props of the fixture are no object')
  return parsed
}
const nodes = () => [
  { id: 'a', type: 'card', props: stored() },
  { id: 'b', type: 'bare', props: stored() },
]

function expectOnlyDeclared(root: ParentNode): void {
  const card = root.querySelector('.card')
  const bare = root.querySelector('.bare')
  expect([...(card?.querySelectorAll('p') ?? [])].map((part) => part.textContent)).toEqual([
    'from extends',
    'from a mixin',
    'a heading',
    'the text',
    'a note',
    'media',
  ])
  expect(card?.getAttributeNames()).toEqual(['class'])
  expect(card?.getAttribute('class')).toBe('card')
  expect(bare?.getAttributeNames()).toEqual(['class'])
  expect(bare?.textContent).toBe('bare')
  expect(root.querySelector('img, script, [onclick], [hidden]')).toBeNull()
}

const inElement = (html: string): HTMLElement => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}

const serverHtml = (tree: BlockNode[]) => renderToString(createSSRApp(BlockRenderer, { nodes: tree }))

const places: [string, (tree: BlockNode[], check: (root: ParentNode) => void) => Promise<void>][] = [
  ['the server HTML', async (tree, check) => check(inElement(await serverHtml(tree)))],
  [
    'the hydrated page',
    async (tree, check) => {
      const host = inElement(await serverHtml(tree))
      document.body.append(host)
      const app = createSSRApp(BlockRenderer, { nodes: tree })
      app.mount(host)
      await nextTick()
      check(host)
      app.unmount()
      host.remove()
    },
  ],
  [
    'the editable preview',
    async (tree, check) => {
      const wrapper = await mountSuspended(BlockRenderer, { props: { nodes: tree, editable: true } })
      check(inElement(wrapper.html()))
      wrapper.unmount()
    },
  ],
]

describe.each(places)('stored values a block does not declare, in %s', (_place, show) => {
  it.each([
    ['an event attribute', { onclick: 'window.__ran = true' }],
    ['a forced DOM property', { '.innerHTML': '<img src=x>' }],
    ['the hyphenated spelling of a declared name', { 'body-text': '<img src=x>' }],
    ['a value of a removed field', { subtitle: 'of a removed field' }],
    ['a removed field with the name of an attribute', { hidden: true }],
  ])('leaves out %s', async (_case, extra) => {
    await show([{ id: 'a', type: 'card', props: { heading: 'a heading', ...extra } }], (root) => {
      const card = root.querySelector('.card')
      expect(card?.getAttributeNames()).toEqual(['class'])
      expect([...(card?.querySelectorAll('p') ?? [])].map((part) => part.textContent)).toEqual([
        '',
        '',
        'a heading',
        '',
        '',
        '',
      ])
      expect(root.querySelector('img')).toBeNull()
    })
  })

  it('passes exactly the declared names, from props, mixins and extends', async () => {
    await show(nodes(), expectOnlyDeclared)
  })
})
