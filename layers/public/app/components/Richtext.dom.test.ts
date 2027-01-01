import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { useNuxtApp } from '#app'
import { boundaryCast } from '#kestrel/cast'
import { sanitizedHtmlKey } from '../sanitized-html-key'
import KestrelRichtext from './Richtext.vue'

const textKeys = (store: object): string[] => Object.keys(store).filter((key) => key.startsWith('sanitized:'))

function held() {
  const app = useNuxtApp()
  return {
    payload: textKeys(app.payload.data),
    asyncData: textKeys(app._asyncData),
    errors: textKeys(app.payload._errors),
  }
}

function heldSince(before: ReturnType<typeof held>) {
  const now = held()
  const added = (store: keyof typeof now) => now[store].filter((key) => !before[store].includes(key))
  return { payload: added('payload'), asyncData: added('asyncData'), errors: added('errors') }
}

const only = (html: string) => {
  const keys = [sanitizedHtmlKey(html)]
  return { payload: keys, asyncData: keys, errors: keys }
}

const nothing = { payload: [], asyncData: [], errors: [] }

describe('KestrelRichtext', () => {
  it('renders allowed markup unchanged inside one div', async () => {
    const html = '<h2>Title</h2><p>Some <strong>bold</strong> text and <a href="https://example.com">a link</a>.</p>'
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html } })

    expect(wrapper.get('div').element.innerHTML).toBe(html)
  })

  it('drops a script element and an inline event handler', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, {
      props: { html: '<p>hi</p><script>alert(1)</script><img src="x" onerror="alert(1)">' },
    })

    const root = wrapper.get('div')
    expect(root.find('script').exists()).toBe(false)
    expect(root.get('p').text()).toBe('hi')
    expect(root.get('img').attributes('onerror')).toBeUndefined()
    expect(root.element.innerHTML).not.toContain('alert')
  })

  it.each([
    ['<script src="https://example.com/a.js"></script>', ''],
    ['<p><img src="x" onerror="alert(1)"></p>', '<p><img src="x"></p>'],
    ['<p><a href="javascript:alert%281%29">more</a></p>', '<p><a>more</a></p>'],
  ])('cleans a text that was stored without being sanitized: %s', async (html, shown) => {
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html } })

    expect(wrapper.get('div').element.innerHTML).toBe(shown)
  })

  it('shows the text of a link that leads nowhere, without a link and without the id behind it', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, {
      props: { html: '<p>See <a href="#" data-kestrel-broken="pages:p1">the <b>plan</b></a>.</p>' },
    })

    expect(wrapper.get('div').element.innerHTML).toBe('<p>See the <b>plan</b>.</p>')
  })

  it('renders nothing for a value that is no text', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    for (const value of [['<p>Tide</p>'], { html: '<p>Tide</p>' }, 3]) {
      const wrapper = await mountSuspended(KestrelRichtext, { props: { html: boundaryCast<string>(value, 'json') } })

      expect(wrapper.get('div').element.innerHTML).toBe('')
    }
  })

  it('renders nothing inside the div without html', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html: null } })

    expect(wrapper.get('div').element.innerHTML).toBe('')
  })

  it('passes a class through to its div', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, {
      props: { html: '<p>hi</p>' },
      attrs: { class: 'block-prose' },
    })

    expect(wrapper.get('div').classes()).toContain('block-prose')
  })

  it('holds one entry for the text it shows, however often that changes, and none after it is removed', async () => {
    const before = held()
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html: '<p>Tide</p>' } })

    for (let i = 0; i < 20; i += 1) {
      await wrapper.setProps({ html: `<p>Tide ${i}</p>` })
      await vi.waitFor(() => expect(wrapper.get('div').text()).toBe(`Tide ${i}`))
    }

    await vi.waitFor(() => expect(heldSince(before)).toEqual(only('<p>Tide 19</p>')))
    wrapper.unmount()
    await vi.waitFor(() => expect(heldSince(before)).toEqual(nothing))
  })

  it('keeps the entry of a text as long as one of two places shows it', async () => {
    const before = held()
    const html = '<p>Harbour</p>'
    const first = await mountSuspended(KestrelRichtext, { props: { html } })
    const second = await mountSuspended(KestrelRichtext, { props: { html } })

    first.unmount()
    await nextTick()

    expect(heldSince(before)).toEqual(only(html))
    expect(second.get('div').element.innerHTML).toBe(html)
    second.unmount()
    await vi.waitFor(() => expect(heldSince(before)).toEqual(nothing))
  })

  it('keeps the entry of a text that is kept alive out of sight and shows it again', async () => {
    const before = held()
    const html = '<p>Ferry</p>'
    const shown = ref(true)
    const wrapper = await mountSuspended(
      defineComponent({
        setup: () => () =>
          h('div', [h(KeepAlive, null, { default: () => (shown.value ? h(KestrelRichtext, { html }) : null) })]),
      }),
    )

    shown.value = false
    await nextTick()
    await nextTick()
    expect(heldSince(before)).toEqual(only(html))
    shown.value = true
    await nextTick()

    expect(wrapper.html()).toContain(html)
    wrapper.unmount()
    await vi.waitFor(() => expect(heldSince(before)).toEqual(nothing))
  })

  it('cleans a text the static cache holds before it shows it', async () => {
    const html = '<p>Lighthouse</p>'
    const app = useNuxtApp()
    app.static.data[sanitizedHtmlKey(html)] = '<p>Cached</p><img src="x" onerror="alert(1)">'

    const wrapper = await mountSuspended(KestrelRichtext, { props: { html } })

    expect(wrapper.get('div').element.innerHTML).toBe('<p>Cached</p><img src="x">')
    wrapper.unmount()
    Reflect.deleteProperty(app.static.data, sanitizedHtmlKey(html))
  })

  it('cleans a text the payload holds before hydration shows it', async () => {
    const html = '<p>Breakwater</p>'
    const app = useNuxtApp()
    const rendered = app.payload.serverRendered
    app.payload.data[sanitizedHtmlKey(html)] = '<p>Rendered</p><img src="x" onerror="alert(1)">'
    app.payload.serverRendered = true
    app.isHydrating = true

    try {
      const wrapper = await mountSuspended(KestrelRichtext, { props: { html } })

      expect(wrapper.get('div').element.innerHTML).toBe('<p>Rendered</p><img src="x">')
      wrapper.unmount()
    } finally {
      app.isHydrating = false
      app.payload.serverRendered = rendered
      Reflect.deleteProperty(app.payload.data, sanitizedHtmlKey(html))
    }
  })
})
