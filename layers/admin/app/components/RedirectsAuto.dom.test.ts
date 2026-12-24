import { flushPromises } from '@vue/test-utils'
import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AdminSchema, AutoRedirect } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { useSchema } from '../composables/useSchema'
import RedirectsAuto from './RedirectsAuto.vue'

const schema: AdminSchema = {
  locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
  collections: [],
  features: ['redirects'],
  capabilities: {
    listAutoRedirects: { method: 'GET', path: '/admin/redirects/auto' },
    removeAutoRedirect: { method: 'DELETE', path: '/admin/redirects/auto/*path' },
  },
}

const moved: AutoRedirect = { from: '/ueber-uns/team', to: '/team', type: 'pages', docId: 'p2', locale: 'de', seq: 4 }

describe('RedirectsAuto', () => {
  const unregisterAll: (() => void)[] = []

  afterEach(() => {
    unregisterAll.splice(0).forEach((unregister) => unregister())
    useSchema().clear()
  })

  it('reads the redirects again with the reload of its head, and puts no second button in the box of a failed load', async () => {
    let failing = true
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', {
      method: 'GET',
      handler: (event) => {
        if (!failing) return [moved]
        event.node.res.statusCode = 500
        return { error: 'boom', code: 'INTERNAL', retryable: false }
      },
    }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    expect(wrapper.find('.ui-alert--error button.ui-button--secondary').exists()).toBe(false)
    expect(wrapper.find('.ui-alert--error .ui-alert__actions').exists()).toBe(false)
    failing = false
    await wrapper.get('.ui-panel__aside button').trigger('click')

    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says that nothing has moved in the empty box of the other lists', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.find('.ui-empty').exists()).toBe(true))
    expect(wrapper.get('.ui-empty__title').text()).toBe(en['redirects.auto.empty'])
    expect(wrapper.find('.ui-empty__icon').exists()).toBe(true)
    wrapper.unmount()
  })

  it('labels its reload button with a visible word, not only an icon', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [moved] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))
    const reload = wrapper.get('.ui-panel__aside button')
    expect(reload.text()).toBe(en['redirects.auto.reload'])
    expect(reload.get('.ui-button__icon').attributes('data-icon')).toBe('rotate-cw')
    wrapper.unmount()
  })

  it('is a panel with its title in the head and the explanation behind the info button', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [moved] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))

    expect(wrapper.get('.ui-panel__head h2').text()).toBe(en['redirects.auto.title'])
    expect(wrapper.find('.ui-panel__head .ui-field-help').exists()).toBe(true)
    expect(wrapper.text()).not.toContain(en['redirects.auto.desc'])
    wrapper.unmount()
  })

  it('lists each moved page\'s old address with its current one', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => [moved] }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto)
    await vi.waitFor(() => expect(wrapper.findAll('tbody td').length).toBeGreaterThan(0))

    const cells = wrapper.findAll('tbody td').map((cell) => cell.text())
    expect(cells.slice(0, 2)).toEqual(['/ueber-uns/team', '/team'])
    expect(wrapper.get('tbody button').attributes('aria-label')).toBe('Remove the redirect from /ueber-uns/team')
    wrapper.unmount()
  })

  it('removes a redirect by its old address and reloads the list', async () => {
    let listed: AutoRedirect[] = [moved]
    const removed: string[] = []
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto', { method: 'GET', handler: () => listed }))
    unregisterAll.push(registerEndpoint('/api/admin/redirects/auto/ueber-uns/team', {
      method: 'DELETE',
      handler: () => {
        removed.push('/ueber-uns/team')
        listed = []
        return {}
      },
    }))
    await useSchema().load()

    const wrapper = await mountSuspended(RedirectsAuto, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('tbody button').exists()).toBe(true))
    await wrapper.get('tbody button').trigger('click')
    expect(removed).toEqual([])
    await vi.waitFor(() => expect(document.body.textContent).toContain('/ueber-uns/team stops redirecting'))
    const confirm = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Remove redirect')
    confirm?.click()
    await vi.waitFor(() => expect(wrapper.find('.redirects-auto__empty').exists()).toBe(true))

    expect(removed).toEqual(['/ueber-uns/team'])
    wrapper.unmount()
  })

  it('renders nothing to list without the capability', async () => {
    unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => ({ ...schema, capabilities: {} }) }))
    await useSchema().load()
    const wrapper = await mountSuspended(RedirectsAuto)
    await flushPromises()
    expect(wrapper.find('tbody').exists()).toBe(false)
    wrapper.unmount()
  })
})
