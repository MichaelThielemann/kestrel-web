import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import KestrelRichtext from './Richtext.vue'

describe('KestrelRichtext', () => {
  it('renders allowed markup unchanged inside one div', async () => {
    const html = '<h2>Title</h2><p>Some <strong>bold</strong> text and <a href="https://example.com">a link</a>.</p>'
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html } })

    expect(wrapper.get('div').element.innerHTML).toBe(html)
  })

  it('drops a script element and an inline event handler', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html: '<p>hi</p><script>alert(1)</script><img src="x" onerror="alert(1)">' } })

    const root = wrapper.get('div')
    expect(root.find('script').exists()).toBe(false)
    expect(root.get('p').text()).toBe('hi')
    expect(root.get('img').attributes('onerror')).toBeUndefined()
    expect(root.element.innerHTML).not.toContain('alert')
  })

  it('renders nothing inside the div without html', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html: null } })

    expect(wrapper.get('div').element.innerHTML).toBe('')
  })

  it('passes a class through to its div', async () => {
    const wrapper = await mountSuspended(KestrelRichtext, { props: { html: '<p>hi</p>' }, attrs: { class: 'block-prose' } })

    expect(wrapper.get('div').classes()).toContain('block-prose')
  })
})
