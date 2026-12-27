import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h, nextTick } from 'vue'
import AdminBar from './AdminBar.vue'

describe('KestrelAdminBar', () => {
  it('renders the title as the page heading, the context beside it, then tabs and actions', async () => {
    const wrapper = await mountSuspended(AdminBar, {
      props: { title: 'Insights' },
      slots: { context: () => 'Kern 7.0.0 · 12 Module', tabs: () => 'tabs', default: () => 'actions' },
    })

    expect(wrapper.get('h1.admin-bar__title').text()).toBe('Insights')
    expect(wrapper.get('p.admin-bar__context').text()).toBe('Kern 7.0.0 · 12 Module')
    const root = wrapper.get('header').element
    const order = Array.from(root.children, (child) => child.className)
    expect(order).toEqual(['admin-bar__head', 'admin-bar__tabs', 'admin-bar__end'])
    wrapper.unmount()
  })

  it('leaves out the context, tabs and actions it is not given', async () => {
    const wrapper = await mountSuspended(AdminBar, { props: { title: 'Übersicht' } })

    expect(wrapper.find('.admin-bar__context').exists()).toBe(false)
    expect(wrapper.find('.admin-bar__tabs').exists()).toBe(false)
    expect(wrapper.find('.admin-bar__actions').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ends with the account after the actions', async () => {
    const wrapper = await mountSuspended(AdminBar, { props: { title: 'Media' }, slots: { default: () => 'actions' } })

    const end = wrapper.get('.admin-bar__end').element
    expect(Array.from(end.children, (child) => child.className.split(' ')[0])).toEqual([
      'admin-bar__actions',
      'ui-separator',
      'admin-bar__tools',
    ])
    expect(
      wrapper.get('.admin-bar__tools').element.lastElementChild?.classList.contains('admin-account__trigger'),
    ).toBe(true)
    wrapper.unmount()
  })

  it('keeps the account at the end when the bar has no actions', async () => {
    const wrapper = await mountSuspended(AdminBar, { props: { title: 'System' } })

    expect(wrapper.get('.admin-bar__end').element.lastElementChild?.classList.contains('admin-bar__tools')).toBe(true)
    expect(
      wrapper.get('.admin-bar__tools').element.lastElementChild?.classList.contains('admin-account__trigger'),
    ).toBe(true)
    wrapper.unmount()
  })

  it.each(['Übersicht', 'Insights'])('sets the tools off in a head without actions too (%s)', async (title) => {
    const wrapper = await mountSuspended(AdminBar, { props: { title, tabbed: title === 'Insights' } })

    expect(
      Array.from(wrapper.get('.admin-bar__end').element.children, (child) => child.className.split(' ')[0]),
    ).toEqual(['ui-separator', 'admin-bar__tools'])
    await flushPromises()
    expect(wrapper.get('.admin-bar__divider').attributes('data-dangling')).toBeUndefined()
    wrapper.unmount()
  })

  it('sets the tools off from the actions with the shared separator, which screen readers skip', async () => {
    const wrapper = await mountSuspended(AdminBar, { props: { title: 'Media' }, slots: { default: () => 'actions' } })

    const line = wrapper.get('.admin-bar__tools').element.previousElementSibling
    expect(line?.classList.contains('ui-separator')).toBe(true)
    expect(line?.previousElementSibling?.classList.contains('admin-bar__actions')).toBe(true)
    expect(line?.getAttribute('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('takes an own heading through the title slot', async () => {
    const wrapper = await mountSuspended(AdminBar, { slots: { title: () => 'System' } })

    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.get('.admin-bar__head').text()).toBe('System')
    wrapper.unmount()
  })

  it('marks a bar whose title, actions and tools do not fit one row, also after an action appears', async () => {
    const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    const client = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')
    Object.defineProperty(Element.prototype, 'clientWidth', {
      configurable: true,
      get(this: Element) {
        return this.classList.contains('admin-bar') ? 400 : 0
      },
    })
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        if (this.classList.contains('admin-bar__actions')) return this.querySelectorAll('button').length * 100
        return this.classList.contains('admin-bar__tools') ? 100 : 0
      },
    })
    try {
      const wrapper = await mountSuspended(AdminBar, {
        attachTo: document.body,
        props: { title: 'Media' },
        slots: { default: () => [h('button', 'One'), h('button', 'Two')] },
      })
      await nextTick()
      const bar = wrapper.get('.admin-bar')
      expect(bar.attributes('data-wrapped')).toBeUndefined()

      wrapper
        .get('.admin-bar__actions')
        .element.append(document.createElement('button'), document.createElement('button'))
      await new Promise((resolve) => setTimeout(resolve, 0))
      await nextTick()

      expect(bar.attributes('data-wrapped')).toBe('true')
      const end = wrapper.get('.admin-bar__end').element
      expect(Array.from(end.children, (child) => child.className.split(' ')[0])).toEqual([
        'admin-bar__tools',
        'admin-bar__actions',
        'ui-separator',
      ])
      expect(wrapper.get('.admin-bar__actions').attributes('data-primary-first')).toBe('true')
      wrapper.unmount()
    } finally {
      if (offset) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offset)
      if (client) Object.defineProperty(Element.prototype, 'clientWidth', client)
      else Reflect.deleteProperty(Element.prototype, 'clientWidth')
    }
  })
})
