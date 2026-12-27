import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import KestrelRichtext from './Richtext.vue'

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
})
