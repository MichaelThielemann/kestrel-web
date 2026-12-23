import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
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
    expect(Array.from(end.children, (child) => child.className.split(' ')[0])).toEqual(['admin-bar__actions', 'admin-bar__tools'])
    expect(wrapper.get('.admin-bar__tools').element.lastElementChild?.classList.contains('admin-account__trigger')).toBe(true)
    wrapper.unmount()
  })

  it('keeps the account at the end when the bar has no actions', async () => {
    const wrapper = await mountSuspended(AdminBar, { props: { title: 'System' } })

    expect(wrapper.get('.admin-bar__end').element.lastElementChild?.classList.contains('admin-bar__tools')).toBe(true)
    expect(wrapper.get('.admin-bar__tools').element.lastElementChild?.classList.contains('admin-account__trigger')).toBe(true)
    wrapper.unmount()
  })

  it('sets the tools off from the actions with a divider that screen readers skip', async () => {
    const wrapper = await mountSuspended(AdminBar, { props: { title: 'Media' }, slots: { default: () => 'actions' } })

    const first = wrapper.get('.admin-bar__tools').element.firstElementChild
    expect(first?.classList.contains('admin-bar__divider')).toBe(true)
    expect(first?.getAttribute('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('takes an own heading through the title slot', async () => {
    const wrapper = await mountSuspended(AdminBar, { slots: { title: () => 'System' } })

    expect(wrapper.find('h1').exists()).toBe(false)
    expect(wrapper.get('.admin-bar__head').text()).toBe('System')
    wrapper.unmount()
  })
})
